# Tools

One website for all my tools: YouTube transcriber, reel transcriber, X feed, and more to come.

**Status:** the reel transcriber works. The YouTube transcriber and X feed still show sample data.

## Run it

Needs Python 3, [`yt-dlp`](https://github.com/yt-dlp/yt-dlp), and about 5 GB of disk for the libraries and model.

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt   # first time only
.venv/bin/python server.py
```

Then open <http://127.0.0.1:8000/>. The other pages also work by opening `index.html` directly.

Transcription runs on your computer (Whisper, on an NVIDIA GPU if there is one). Without an NVIDIA GPU you can leave the two `nvidia-` lines out of `requirements.txt`. Instagram may block downloads; upload the video file instead.

## Layout

| Folder | Tool |
|---|---|
| `yt-transcriber/` | YouTube transcriber |
| `reel-transcriber/` | Instagram reel transcriber |
| `x-feed/` | X posts and replies by account |

`index.html`, `home.js` and `style.css` at the top are the home page and the shared look. `server.py` serves the site and does the transcribing.
