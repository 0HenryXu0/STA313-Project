# Teamwork 101 - STA313 Final Project

## Start working

### 1. Open up a port

The data sets needs to be served from a running server, so just opening `index.html` won't work. There are many ways to do this:

First open a terminal, if you are on VS Code you can do it by pressing ``Ctrl + ` ``.

- If you have Python, run `python3 -m http.server` in terminal
- If you have Mac or Linux, run `nc -l -p 8080` in termincal

**Note**: Keep terminal open when working, the server needs to be alive to serve assets. You can close it by pressing `Ctrl + C` in terminal when you are done working.

### 2. See the visualization on the web

Visit this website in your browser: https://localhost:8000 

### 3. Refresh page after making a change

If you made any changes on any JS, HTML or CSS files, you may need to refresh the page to see it updated on the web. 

## Project structure

- `index.html` is the entry point for all four chapters.
- `web/scroll-story.js` draws the charts and moves the shared city marks as you scroll.
- `styles.css` defines the layout and chart styles.
- `datasets/cleaned/` contains the CSV inputs used by the story.
- `charts.html` opens the original individual charts, rendered by `web/charts/q1.js` through `web/charts/q4.js`.
