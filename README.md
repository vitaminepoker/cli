<p align="center">
  <a href="https://vitaminepoker.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/vitaminepoker/cli/main/assets/logo-for-dark-pages.svg">
      <img alt="Vitamine" src="https://raw.githubusercontent.com/vitaminepoker/cli/main/assets/logo-for-light-pages.svg" width="350">
    </picture>
  </a>
</p>

<p align="center">Your poker hands and a GTO solver, from your terminal or your AI agent.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@vitaminepoker/cli"><img alt="npm version" src="https://img.shields.io/npm/v/%40vitaminepoker%2Fcli"></a>
  <a href="https://github.com/vitaminepoker/cli/actions/workflows/check.yml"><img alt="Check" src="https://github.com/vitaminepoker/cli/actions/workflows/check.yml/badge.svg?branch=main"></a>
  <a href="#check-the-package-yourself"><img alt="npm provenance" src="https://img.shields.io/badge/npm-provenance-blue"></a>
  <a href="#install"><img alt="Node 24 or newer" src="https://img.shields.io/badge/node-%3E%3D24-blue"></a>
  <a href="https://github.com/vitaminepoker/cli/blob/main/LICENSE"><img alt="Apache-2.0 licence" src="https://img.shields.io/badge/licence-Apache--2.0-blue"></a>
</p>

<p align="center">
  <a href="https://vitaminepoker.com">Website</a> ·
  <a href="https://vitaminepoker.com/app">App</a> ·
  <a href="https://vitaminepoker.com/docs">Docs</a> ·
  <a href="https://vitaminepoker.com/manifesto">Manifesto</a> ·
  <a href="https://vitaminepoker.com/pricing">Pricing</a>
</p>

# vitamine

`vitamine` is the command-line program of [Vitamine](https://vitaminepoker.com), a poker study service. It imports your hand histories and asks the same questions as the Vitamine API: your results by spot, the strategy of a spot, one hand, equity and ICM. At a terminal it prints a table when the answer fits one, and JSON otherwise. In a pipe it prints JSON, so your own AI agent can use it too.

## Install

You need Node 24 or newer, on macOS or Linux. On Windows, use it inside WSL: outside it, `vitamine login` stores no key.

```sh
npm install -g @vitaminepoker/cli
```

Update it with the same command. The package name is `@vitaminepoker/cli`. The npm package named `vitamine` is not ours.

## Use

[Make an account](https://vitaminepoker.com/sign-up), create an API key at <https://vitaminepoker.com/app/connect/keys>, then:

```sh
vitamine login
vitamine whoami
vitamine import ~/Downloads/HH20260101.txt
vitamine import list
vitamine --help
```

An agent starts with `vitamine commands --json`, which describes every command, its input and its output.

What each tool asks for and answers, and what every number means: [the docs](https://vitaminepoker.com/docs).

## What it reads, writes and sends

- It sends requests to one address only: `https://vitaminepoker.com`, or the address you set in `VITAMINE_API_URL`. At a terminal it names that other address on standard error before it sends anything. It follows no redirect.
- It has no telemetry and no update check: `vitamine --help`, `vitamine commands` and `vitamine logout` send nothing.
- Each request carries your API key, the version of `vitamine`, and the values you give to the command. `vitamine help records` says what the service keeps.
- A key stored by `vitamine login` is sent only to the address it was stored for.
- It writes one file: `credentials.json`, in the folder of `VITAMINE_CONFIG_DIR`, else in `$XDG_CONFIG_HOME/vitamine`, else in `~/.config/vitamine`. Only your user can read it. `vitamine login` writes it and `vitamine logout` deletes it. Login makes its own folder (the last two) private to you; a folder you name in `VITAMINE_CONFIG_DIR` keeps its mode.
- It never prints your API key. `vitamine whoami` shows the first 12 characters.
- It opens no hand history unless you name it: `vitamine import <path>` reads only that file, or that folder with its subfolders.
- In a folder and its subfolders it skips names that start with a dot and does not follow symbolic links. It reads the first 4,096 bytes of each other file, then reads whole only the hand histories of one site.
- A single file, or a zip file, is read and sent whole, with everything in it.
- When it recognises no hand history in the path you name, it stops and sends nothing.
- For an import it sends the name, the size, the SHA-256 and the poker site of the file, then the file. A folder is sent as one zip file with the name of the folder, and the zip file holds the names of the files in it, with their subfolders.
- When Vitamine does not read the poker site of a file, it sends the name, the size, the SHA-256 and the site, and not the file itself.
- It is two JavaScript files that use only Node's own modules. One of these modules, `node:child_process`, can start programs, and `vitamine` starts none. The package has no dependency and no install script.

A test in this repository holds each line of this list (`src/__tests__/statement.spec.ts`).

## Check the package yourself

From 0.1.0 on, each version is built and published by this repository's GitHub Actions, with npm provenance: npm shows the commit and the workflow that made it. The build gives the same bytes each time:

```sh
npm ci --ignore-scripts
npm run build
npm pack @vitaminepoker/cli@0.2.0
tar -xzf vitaminepoker-cli-0.2.0.tgz
diff -r dist package/dist
```

Check out the tag of the same version first, here `v0.2.0`.

## Work on the code

```sh
npm ci --ignore-scripts
npm run check-types
npm test
npm run build
node dist/vitamine.mjs --help
```

The program starts from `dist/`, so build it before you start it.

`src/` holds the program. `packages/api-contract/` holds every tool with its input, its output and its description. The folders beside it hold the few functions the program needs.

Each version comes to this repository as a whole, so a pull request is not merged here. We carry a good patch over by hand, and it comes out with the next version.

Found a problem? Write to support@vitaminepoker.com. For a security problem, read [SECURITY.md](SECURITY.md).

## Licence

[Apache-2.0](LICENSE). Copyright 2026 Chapter Five SL. The licence covers the code of this repository. It gives no right to the name or the logo of Vitamine. The program contains code of other packages; their licences are in `dist/THIRD-PARTY-NOTICES.txt`.
