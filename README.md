# Teamwork 101 - STA313 Final Project

## Start working

Run `python3 -m http.server 8000` from the project folder and visit <http://localhost:8000/>. Keep the server running while you explore the story so the page can read the datasets.

## Project structure

- `index.html` is the entry point for all four chapters.
- `web/scroll-story.js` draws the charts and moves the shared city marks as you scroll.
- `styles.css` defines the layout and chart styles.
- `datasets/cleaned/` contains the CSV inputs used by the story.
- `charts.html` opens the original individual charts, rendered by `web/charts/q1.js` through `web/charts/q4.js`.
