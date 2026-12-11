# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue or discussion.

Use GitHub's private reporting: open the
[Security tab](https://github.com/semipress/semipress/security) of this repository
and choose **Report a vulnerability**. Include what you found, how to reproduce
it, and which part is affected (`cli/`, `web/`, `studio/` or an extension package).

We aim to reply within a week, to keep you updated while we fix it, and to credit
you in the release notes if you'd like that.

## What is covered

The code in this repository. Semipress has no hosted service of its own yet, so
problems in someone else's deployment (their hosting, database or keys) belong to
whoever runs it, though we're glad to hear about a pattern in our code or docs that
makes those mistakes easy.

## Supported versions

Semipress hasn't had its first tagged release. Fixes go into `main`.

## Good to know

- The Studio runs only on the author's own computer, on `127.0.0.1`, behind a
  token. Reports about reaching it from another machine or another website are
  welcome.
- Secrets (database keys, API keys) belong in `.env` files and host settings and
  are never committed. If you find one in this repository's history, please report
  it the same way.
