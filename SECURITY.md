# Reporting a security issue

Please [report vulnerabilities privately on GitHub](https://github.com/zigamrzlikar/wurstcase/security/advisories/new). Keep the details out of public issues and pull requests.

Tell me which version or commit you used, what you expected Wurstcase to let you do and what happened instead. If you can reproduce it with a small sample project, that's ideal. Leave out real credentials, customer data and private code.

## Running Wurstcase

Wurstcase listens on `127.0.0.1` and checks where requests come from. It has no user accounts. Keep it off the public internet.

The [safety notes](docs/safety.md) explain what agents can read, what happens to imported requests and why a temporary copy of your app can still reach a production database.
