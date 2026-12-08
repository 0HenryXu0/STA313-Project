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

- Project entry point is index.html.
- Source codes are in `web/`, and each question has its own JavaScript file.
- We are not using anything R related for the final product.
- Styles are currently written in a single file in `styles.css`
- The Ontario overview on Figures 3 and 4 uses [Natural Earth’s 1:50m provincial boundaries](https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-1-states-provinces/). The dashed frame shows the approximate extent of the main map.

