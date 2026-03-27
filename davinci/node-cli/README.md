<div align="center">

<img src="https://raw.githubusercontent.com/satiyap/davinci/main/web/public/davinci.png" alt="Davinci" width="100" />

# davinci-drawingsjs

**Plain text in. Beautiful sequence diagrams out.**

[![npm](https://img.shields.io/npm/v/davinci-drawingsjs)](https://www.npmjs.com/package/davinci-drawingsjs)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

</div>

---

Zero-dependency CLI that renders a simple DSL into publication-quality sequence diagrams (SVG & PNG).

## Quick Start

```bash
# SVG output
npx davinci-drawingsjs diagram.dsl -o diagram.svg

# PNG output
npx davinci-drawingsjs diagram.dsl -o diagram.png

# PNG at 2x retina
npx davinci-drawingsjs diagram.dsl -f png -s 2 -o diagram@2x.png

# Apply a theme
npx davinci-drawingsjs diagram.dsl -t vivid -o diagram.svg

# Pipe from stdin
cat diagram.dsl | npx davinci-drawingsjs - -o output.svg
```

## Options

| Flag | Description | Default |
|---|---|---|
| `-o, --output <file>` | Output file (stdout if omitted) | stdout |
| `-f, --format <fmt>` | `svg` or `png` | `svg` |
| `-s, --scale <n>` | Scale factor for PNG | `1` |
| `-t, --theme <name>` | `default` · `vivid` · `corporate` · `ocean` · `earth` · `neon` | `default` |

> PNG output requires `@resvg/resvg-js` — install it alongside: `npm i @resvg/resvg-js`

## Example

```
title: Order Processing

actor Customer
participant "Web App" as App
database "Order DB" as DB

Customer -> App: Place order
App -> DB: Insert order
DB --> App: Confirmed
App --> Customer: Show confirmation
```

```bash
npx davinci-drawingsjs order.dsl -o order.svg
```

## DSL Syntax

Full reference: [Davinci DSL Documentation](https://github.com/satiyap/davinci#dsl-reference)

## License

MIT
