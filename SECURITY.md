# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue or pull
request. Use GitHub's private reporting form:

**[Report a vulnerability](https://github.com/circuit-weather/circuit-weather/security/advisories/new)**

(also under the repository's **Security** tab, **Report a vulnerability**).
Only the maintainer sees the report. Include what you found, how to reproduce
it, and what an attacker could do with it.

This is a one-person project, so replies come on a best-effort basis. You
should hear back within a week. Once a fix ships, the advisory is published
with credit to you, unless you'd rather stay anonymous.

## Supported versions

Only the live site, [circuit-weather.racing](https://circuit-weather.racing),
and the current `main` branch are supported. Fixes are deployed there; older
builds are not patched.

## Scope

The web app and its Cloudflare Worker in this repository. Problems in the
weather or race-data services it reads from should go to those services.
