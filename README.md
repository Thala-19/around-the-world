# Around The World

## Description
A web app providing a graph view and analytics export tool for AIESEC EXPA. It accepts an AIESEC access token, local committee (LC) ID, product, exchange status, and date range, then queries the AIESEC Analytics API and GIS GraphQL API to retrieve committee names and end-to-end (E2E) application analytics.

## Repository Structure
- `index.html` — Web interface with inputs for Access Token, LC, Product, Status, Start Date, and End Date, plus a graph view container.
- `styles.css` — Styling for the web interface.
- `app.js` — Connects the form submit button to `exportCustomizedAnalytics` in `e2ec.js`.
- `e2ec.js` — Parameterized E2E analytics export module that fetches data from the AIESEC APIs and builds a home-to-host data matrix.
- `e2e.js` — Standalone E2E analytics script.
- `performance.js` — Performance analytics script.
- `package.json` / `package-lock.json` — Node.js dependencies (`get-graphql-schema`, `graphql`).

## Requirements
- A modern web browser with ES module support.
- A valid AIESEC EXPA access token.
- Node.js and npm (if installing the dependencies listed in `package.json`).

## Installation
Clone the repository and install dependencies:

```bash
cd around-the-world
npm install
```

## Usage
1. Serve the project directory with a local static server (since `index.html` loads `app.js` as an ES module).
2. Open the app in your browser.
3. Enter your **Access Token**, **LC** (entity ID), **Product**, **Status**, **Start Date**, and **End Date**.
4. Click **Submit** to invoke `exportCustomizedAnalytics` and query the AIESEC analytics and GraphQL endpoints.

## Project Status
Early development (work in progress). The input form and analytics fetch logic are implemented; the visual graph view container in `index.html` is ready to be populated.

## Contributing
Contributions, bug reports, and suggestions are welcome. Please open an issue or submit a pull request to discuss proposed changes.

## License
No license file is currently specified in this repository.
