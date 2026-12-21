<div align="center">

<img src="https://termix.site/img/logo.svg" width="120" alt="Termix Logo" />

<h1>Termix Registry</h1>

<p>The list of community plugins you can install in Termix</p>

<p>
  <img src="https://img.shields.io/github/stars/Termix-SSH/Termix-Registry?style=flat&label=Stars&color=3574f0&labelColor=1a1a1a" />
  <img src="https://img.shields.io/github/forks/Termix-SSH/Termix-Registry?style=flat&label=Forks&color=3574f0&labelColor=1a1a1a" />
  <a href="https://discord.gg/jVQGdvHDrf"><img alt="Discord" src="https://img.shields.io/discord/1347374268253470720?color=3574f0&labelColor=1a1a1a" /></a>
  <a href="https://donate.termix.site/"><img alt="Donate" src="https://img.shields.io/badge/Donate-Support%20Termix-3574f0?style=flat&labelColor=1a1a1a" /></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/Termix-SSH/Termix-Registry"><img alt="OpenSSF Scorecard" src="https://img.shields.io/ossf-scorecard/github.com/Termix-SSH/Termix-Registry?label=OpenSSF%20Scorecard&style=flat&color=3574f0&labelColor=1a1a1a" /></a>
</p>

</div>

<br />

## Overview

This is the plugin registry for [Termix](https://github.com/Termix-SSH/Termix). Plugins are made by community members, and every version gets checked by a person before it shows up. Admins turn on the community registry from the Plugins page in Termix and can install anything listed here.

There are three lists in here:

- `community/index.json`: the community plugins
- `themes/index.json`: color themes people can pick in Termix under Settings, Look
- `official/index.json`: the old official plugins from before Termix 27.1.0. Most of what they did is built into Termix now. They are no longer maintained, but they stay installable and anyone can take one over

You can also host your own registry and add it to Termix by its URL. See [host your own registry](https://docs.termix.site/develop/registries#host-your-own-registry).

<br />

## Submitting Plugins

1. Build your plugin from the [plugin template](https://github.com/Termix-SSH/Termix-Plugin-Template). The [plugin docs](https://docs.termix.site/develop) cover everything.
2. Release it with the template's Release workflow.
3. Open a pull request here that adds `community/plugins/<id>.json`.

To take over an old official plugin, fork it, keep its id and add `"adopts": "<id>"`. [CONTRIBUTING.md](CONTRIBUTING.md) has the full steps, what reviewers check and what Termix promises plugin authors.

<br />

## Submitting Themes

A theme is one JSON file with colors and sizes, no code. Export your own theme from Termix, add it as `themes/<id>.json`, run `npm run themes` and open a pull request. [CONTRIBUTING.md](CONTRIBUTING.md#submitting-a-theme) has the rules.

<br />

## Official Plugins

The old official plugins are frozen. They still get security fixes for the 26.12 line for three months after Termix 27.1.0, and nothing else. `official/lifecycle.json` says which ones are built into Termix now and has short notices, like a known problem. `official/adoptions.json` has the signed hand offs to community devs.

<br />

## Signing Keys

Termix only trusts offline root keys, two per registry, kept in `trust/<registry>/root.pub`. They sign the yearly certificates of the online keys the workflows use (`trust/<registry>/certs.json`) and the revocation lists (`trust/<registry>/revocations.json`). The [signing keys](https://docs.termix.site/security/signing-keys) page explains how it works, the yearly renewal and what happens if a key leaks. The `trust:new-key`, `trust:revoke`, `trust:sign` and `trust:check` npm scripts do the actual work.

<br />

## Sponsors

For a paid sponsor spot, email [mail@termix.site](mailto:mail@termix.site).

<!-- SPONSORS:START -->

<div align="center">

<br />

<a href="https://www.blacksmith.sh/">
  <img src="https://termix.site/img/sponsors/blacksmith.svg" height="40" alt="Blacksmith" />
</a>
&nbsp;&nbsp;&nbsp;
<a href="https://www.cloudflare.com/">
  <img src="https://termix.site/img/sponsors/cloudflare.png" height="40" alt="Cloudflare" />
</a>
&nbsp;&nbsp;&nbsp;
<a href="https://akamai.com/">
  <img src="https://termix.site/img/sponsors/akamai.svg" height="40" alt="Akamai" />
</a>
&nbsp;&nbsp;&nbsp;
<a href="https://aws.amazon.com/">
  <img src="https://termix.site/img/sponsors/aws.png" height="40" alt="AWS" />
</a>
&nbsp;&nbsp;&nbsp;
<a href="https://rackgenius.com/">
  <img src="https://termix.site/img/sponsors/rackgenius.png" height="40" alt="Rack Genius" />
</a>
&nbsp;&nbsp;&nbsp;
<a href="https://ginernet.com/">
  <img src="https://termix.site/img/sponsors/ginernet.png" height="40" alt="Ginernet" />
</a>
&nbsp;&nbsp;&nbsp;
<a href="https://www.hetzner.com/?mtm_campaign=termix&mtm_medium=referral&mtm_content=sponsoring_link">
  <img src="https://termix.site/img/sponsors/hetzner.png" height="40" alt="Hetzner" />
</a>
&nbsp;&nbsp;&nbsp;
<a href="https://emberswan.com/">
  <img src="https://termix.site/img/sponsors/emberswan.png" height="40" alt="Ember Swan" />
</a>

</div>

<!-- SPONSORS:END -->

<br />

## Support

Report problems with the registry itself (a plugin missing, a broken index) in this repo's [issues](https://github.com/Termix-SSH/Termix-Registry/issues). Bugs in a plugin go to that plugin's own repo, and bugs or ideas for Termix go in the [Termix repo](https://github.com/Termix-SSH/Termix/issues/new/choose).

Questions? Join the [Discord](https://discord.gg/jVQGdvHDrf) server.

<br />

## License

Apache License 2.0. See [LICENSE](LICENSE).
