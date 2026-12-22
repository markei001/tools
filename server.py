"""Local server for the Tools site: serves the pages and transcribes reels.

Listens on 127.0.0.1 only. Run it with: .venv/bin/python server.py
"""
import ctypes
import glob
import json
import os
import re
import site
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get('PORT', 8000))
MAX_UPLOAD = 200 * 1024 * 1024

# Only these files are served, so .git, .venv and cookie files stay private.
FILES = {
    '/index.html', '/home.js', '/style.css',
    *(f'/{tool}/{name}' for tool in ('yt-transcriber', 'reel-transcriber', 'x-feed')
      for name in ('index.html', 'app.js')),
}
TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'}


class Problem(Exception):
    """An error whose message is shown to the user."""


def reel_url(link):
    """Return a clean Instagram URL for the link, or None if it is not one."""
    link = link.strip()
    if not re.match(r'[a-zA-Z][\w+.-]*:', link):
        link = 'https://' + link
    try:
        parts = urlsplit(link)
        host = (parts.hostname or '').removeprefix('www.').removeprefix('m.')
    except ValueError:
        return None
    if parts.scheme not in ('http', 'https') or host != 'instagram.com':
        return None
    match = re.fullmatch(r'/(share/(?:reels?/|p/)?|(?:[\w.]+/)?(?:reels?|p)/)([\w-]+)/?', parts.path)
    if not match:
        return None
    prefix, code = match.groups()
    # Rebuilt from the matched pieces: nothing else from the input is passed on.
    if prefix.startswith('share/'):
        return f'https://www.instagram.com/{prefix}{code}/'
    return f'https://www.instagram.com/p/{code}/'


def download(url, folder):
    command = [
        'yt-dlp', '--ignore-config', '--no-progress', '--playlist-items', '1',
        '--max-filesize', str(MAX_UPLOAD), '-f', 'bestaudio/best',
        '--write-info-json', '-o', str(Path(folder, 'media.%(ext)s')), '--', url,
    ]
    try:
        done = subprocess.run(command, capture_output=True, text=True, timeout=180)
    except FileNotFoundError:
        raise Problem('yt-dlp is not installed.')
    except subprocess.TimeoutExpired:
        raise Problem('Instagram took too long to answer. Try again.')
    media = [p for p in Path(folder).glob('media.*') if p.suffix not in ('.json', '.part')]
    if done.returncode or not media:
        print(done.stderr.strip())
        error = done.stderr.lower()
        if 'no video' in error:
            raise Problem('This post has no video, so there is nothing to transcribe.')
        if 'login' in error or 'rate-limit' in error or 'private' in error:
            raise Problem('Instagram asked for a login or blocked the download. '
                          'Save the video yourself and use "Upload a file".')
        raise Problem('Could not download this post. Check the link, or upload the file instead.')
    info = {}
    for path in Path(folder).glob('*.info.json'):
        data = json.loads(path.read_text(encoding='utf-8'))
        if data.get('_type') != 'playlist':
            info = data
    return media[0], {
        'caption': info.get('description') or '',
        'creator': info.get('uploader') or '',
        'handle': info.get('channel') or '',
    }


def load_cuda_libraries():
    """Load the pip-installed NVIDIA libraries so ctranslate2 can find them."""
    for folder in site.getsitepackages():
        for package in ('cublas', 'cudnn'):
            for path in sorted(glob.glob(f'{folder}/nvidia/{package}/lib/*.so*')):
                try:
                    ctypes.CDLL(path, mode=ctypes.RTLD_GLOBAL)
                except OSError:
                    pass


# Tried in order. A choice that fails is skipped from then on.
CHOICES = [
    ('large-v3-turbo', 'cuda', 'int8'),
    ('small', 'cuda', 'int8'),
    ('small', 'cpu', 'int8'),
]
model = None
busy = threading.Lock()


def transcribe(path):
    global model
    from faster_whisper import WhisperModel
    from faster_whisper.audio import decode_audio
    try:
        audio = decode_audio(str(path))
    except Exception as error:
        print('Could not read the file:', error)
        raise Problem('Could not read audio from this file.')
    while CHOICES:
        name, device, compute = CHOICES[0]
        try:
            if model is None:
                print(f'Loading {name} on {device}. The first run downloads it.')
                model = WhisperModel(name, device=device, compute_type=compute)
            # Without condition_on_previous_text=False, music after the speech can
            # turn into pages of made-up sentences.
            segments, info = model.transcribe(
                audio, vad_filter=True, condition_on_previous_text=False)
            # Transcription happens while iterating, so errors surface here.
            text = ' '.join(s.text.strip() for s in segments)
            # One sentence per line; Whisper's own pieces break mid-sentence.
            text = re.sub(r'(?<=[.!?]) ', '\n', text)
            return {'text': text, 'language': info.language, 'model': f'{name} ({device})'}
        except Exception as error:
            print(f'{name} on {device} failed: {error}')
            # A problem with one file must not switch every later one to a
            # worse model. Fall back only if the model or the GPU is at fault.
            gpu_fault = re.search(r'cuda|memory|cublas|cudnn', str(error), re.I)
            if model is not None and not gpu_fault:
                raise Problem('Could not transcribe this file. See the server window.')
            model = None
            if len(CHOICES) == 1:
                break
            CHOICES.pop(0)
    raise Problem('Transcription failed. See the server window for details.')


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, kind='application/json'):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', kind + '; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-cache')
        self.end_headers()
        self.wfile.write(body)

    def local_host(self):
        port = self.server.server_port
        return self.headers.get('Host') in (f'127.0.0.1:{port}', f'localhost:{port}')

    def do_GET(self):
        if not self.local_host():
            return self.reply(403, {'error': 'Forbidden.'})
        path = urlsplit(self.path).path
        if path.endswith('/'):
            path += 'index.html'
        if path not in FILES:
            return self.reply(404, {'error': 'Not found.'})
        file = ROOT / path.lstrip('/')
        self.reply(200, file.read_bytes(), TYPES[file.suffix])

    def do_POST(self):
        # Other websites must not be able to use this server. The custom header
        # makes the browser ask permission first, which is never granted.
        origin = self.headers.get('Origin')
        if (not self.local_host() or self.headers.get('X-Tools') != '1'
                or origin not in (None, 'http://' + self.headers['Host'])):
            return self.reply(403, {'error': 'Forbidden.'})
        try:
            length = int(self.headers.get('Content-Length', ''))
        except ValueError:
            return self.reply(411, {'error': 'Missing length.'})
        limit = {'/api/link': 4096, '/api/file': MAX_UPLOAD}.get(self.path)
        if limit is None:
            return self.reply(404, {'error': 'Not found.'})
        if not 0 < length <= limit:
            return self.reply(413, {'error': 'The file is empty or larger than 200 MB.'})
        try:
            with tempfile.TemporaryDirectory(prefix='reel-') as folder:
                result = self.handle_link(folder, length) if self.path == '/api/link' \
                    else self.handle_file(folder, length)
            self.reply(200, result)
        except Problem as problem:
            self.reply(422, {'error': str(problem)})
        except Exception as error:
            print('Unexpected error:', repr(error))
            self.reply(500, {'error': 'Something went wrong. See the server window.'})

    def handle_link(self, folder, length):
        try:
            url = reel_url(json.loads(self.rfile.read(length))['link'])
        except (ValueError, KeyError, TypeError, AttributeError):
            url = None
        if not url:
            raise Problem('Enter an Instagram reel link.')
        with busy:
            media, details = download(url, folder)
            return {**details, **transcribe(media)}

    def handle_file(self, folder, length):
        path = Path(folder, 'upload')
        with path.open('wb') as out:
            while length:
                chunk = self.rfile.read(min(length, 1 << 20))
                if not chunk:
                    raise Problem('The upload was cut off. Try again.')
                out.write(chunk)
                length -= len(chunk)
        with busy:
            return transcribe(path)


if __name__ == '__main__':
    load_cuda_libraries()
    server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    print(f'Open http://127.0.0.1:{PORT}/  (Ctrl+C to stop)')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
