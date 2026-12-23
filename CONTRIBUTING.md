# Submitting a plugin

Anyone can list a plugin in the community registry. A person checks every version before it is listed. Admins turn on community plugins in Termix on the Plugins page, and your plugin then shows in Browse with a Community badge.

The full guide is at [docs.termix.site/develop/community-registry](https://docs.termix.site/develop/community-registry).

## What Termix promises you

- Plugin screens run on a frozen plugin kit that ships inside Termix. Core can change its own look and code without breaking your screens.
- `stable-api.json` in the SDK lists everything a plugin can rely on. Termix checks it on every change.
- Nothing on that list is removed or changed without at least 6 months notice in that file, with the date and what to use instead. A security fix is the only exception.

## Before you submit

- Your plugin is in a public GitHub repo with an open source license.
- It was made from the [plugin template](https://github.com/Termix-SSH/Termix-Plugin-Template), or uses the same `.github/workflows/release.yml`.
- `npm test`, `npm run typecheck`, `npm run validate` and `npm run build` pass.
- The id in `manifest.json` is not used by another plugin, unless you are taking an old official one over (see below).
- `manifest.json` has a clear `name`, `description` and `author`, `repository` set to your repo, and a `docs` link or a README that explains how to use it.

## Submit

1. Run the Release workflow in your plugin repo. It builds the `.tmxplug`, publishes it as a GitHub release and records where it was built. No secrets are needed.
2. Open the workflow run. Its summary shows the version and the `sha256` of the file.
3. Fork this repo and add `community/plugins/<id>.json`:

   ```json
   {
     "$schema": "../../community-submission-schema.json",
     "id": "my-plugin",
     "repository": "https://github.com/you/termix-plugin-my-plugin",
     "maintainers": ["you"],
     "versions": [{ "version": "1.0.0", "sha256": "<from the run summary>" }]
   }
   ```

   `maintainers` are the GitHub usernames allowed to send updates. You must be one of them.

4. Open a pull request. The Check submission job downloads your release, checks the `sha256`, the manifest and the build provenance, and writes a summary for the reviewer.
5. A maintainer reviews the source at your release tag. Once it is merged, your plugin is listed within a few minutes.

## Updates

Release the new version, then open a PR that adds it to the top of `versions`. Only a listed maintainer can open it. The reviewer sees what changed since your last listed version and any new capabilities. A listed version can't be swapped for another file, so a fix always ships as a new version.

## Taking over an old official plugin

The official plugins are no longer maintained. You can take one over and keep its users:

1. Fork its repo (`Termix-SSH/Plugin-<Name>`) and keep the id in `manifest.json`.
2. Copy the template's `.github/workflows/release.yml` into your fork and release from it.
3. Submit `community/plugins/<id>.json` as above, with the same id and `"adopts": "<id>"`. The first maintainer in the list is the one Termix shows.
4. The check refuses it when the plugin is built into Termix now, someone already took it over, or `adopts` does not match the id. The reviewer also sees what changed since the last official release and any new capabilities.
5. After the merge, a Termix maintainer approves the hand off and the official key signs it. Termix then shows "New maintainer: you" on that plugin with a Switch button. Nothing moves by itself: each admin decides.

When an admin switches, Termix installs your version and keeps the plugin's tables, settings, stored data and permissions. Updates then come from you. Keep these rules:

- Never edit or remove a migration the official plugin shipped. Add new ones after them.
- Admins can switch back to the official copy only while your version has no migrations it lacks.
- Your plugin is a community plugin, so it can't write tables that belong to core.

## What reviewers check

- The source at the release tag does what the name and description say, and nothing else.
- No obfuscated or minified source, and no code downloaded and run at runtime.
- No network calls, tracking or telemetry the user did not ask for. Anything like that is off by default and explained in the docs.
- Capabilities and permissions are the fewest the plugin needs.
- `package.json` scripts and dependencies don't fetch or run anything unexpected during install or build.
- Secrets and credentials are only used for what the plugin is for, and never sent anywhere else.
- The name and icon don't pretend to be an official plugin.

Before a maintainer looks, the Termix bot runs an AI security review of each new version and posts a `Community plugin review` comment and check on the PR. A high-risk result fails the check. It helps the maintainer and does not replace the human review.

A plugin can be removed or revoked if it breaks these rules later, stops working, or its repo goes away.

## Removing your plugin

Open a PR that deletes `community/plugins/<id>.json`. If you took over an official plugin, its hand off goes away too, and admins can switch back.

## Submitting a theme

A community theme is one JSON file with a name, an author, a base (`dark` or `light`) and only the tokens it changes. It holds no code.

1. In Termix, open Settings, Look, choose Make your own theme from this one, and export it from the editor.
2. Fork this repo and add the file as `themes/<id>.json`. The id is lowercase letters, digits and dashes. Set `author` to your name or GitHub username:

   ```json
   {
     "$schema": "../theme-submission-schema.json",
     "format": 1,
     "name": "My theme",
     "author": "you",
     "base": "dark",
     "tokens": { "content": "#17211c", "accent": "#5fbf8a" }
   }
   ```

3. Run `npm ci` and `npm run themes`. It checks every theme and updates `themes/index.json`.
4. Commit both files and open a pull request.

A theme is checked for these:

- 32 KB at most
- Only token names Termix has, each with a value of its kind and inside its limits
- All text at least 4.5 to 1 against what it sits on. Colors that carry text or sit under it can't be see through
- `field` differs from `content` and `frame`

A theme shows in Termix once it is merged. To remove one, open a pull request that deletes the file and run `npm run themes` again.

## Tests and license

This part is about changing the Registry's own code, not about submitting a plugin. `npm test`, `npm run validate`,
`npm run check:themes` and `npm run trust:check` run on every pull request to the main branch. A change to a script or a
shared action adds or updates a test in `tests/`.

By contributing you agree that your work is licensed under Apache 2.0 and that you have the right to give it, as
[GitHub's terms](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#6-contributions-under-repository-license)
say.

## Questions

Ask in the [Discord](https://discord.gg/jVQGdvHDrf) or open an issue in this repo.
