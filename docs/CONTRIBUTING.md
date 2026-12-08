# Contributing to jsonpath-js

Contributions are always welcome!

## About this repository

This parser uses [Peggy](https://peggyjs.org/) as a parser generator.

## Structure

```
├── dist:        # Build files
├── docs:        # Documents
├── grammar:     # Ppeggy grammar file
├── src:         # Source Codes
└── tests:       # Tests
    ├── RFC9535: # Compatibility Test
```

## Development

1. Fork it!
2. Check out submodules for development / testing: `git submodule update --init --recursive`
3. Create your feature branch: `git checkout -b my-new-feature`
4. Commit your changes: `git commit -am 'Add some feature'`
5. Push to the branch: `git push origin my-new-feature`
6. Submit a pull request :D

### Node.js Version

Use the Node.js version in `.node-version`. The library runs on Node.js 22 or later, but `npm run build` needs a newer release: tsup requires Node.js 22.18 or later, 24.11 or later, or 26.

### Running Locally

```sh
npm install
npm run test
```

### Building the Parser

If you modify the `grammar/jsonpath.pegjs` file, please rebuild the parser.

```sh
npm run build:parser
```
