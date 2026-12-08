# Installing your own instance

This guide puts ussa on a server of yours, for yourself or for people you know. It needs nothing from the official
instance.

## What you need

- **Your own access to the data.** Create an account on the [API manager of
  opentransportdata.swiss](https://api-manager.opentransportdata.swiss/) and subscribe to the product "OJP 2.0": it
  gives you a key. The key is personal. Its limits were 50 requests a minute and 20,000 a day when this was written;
  the server stops by itself at 40 a minute and 16,000 in 24 hours.
- **A server** with Docker, or Node.js 26 and pnpm. The data take about 600 MB at most; building the image needs a few
  more GB, for the time of the build.
- **A public name with HTTPS.** A browser gives the position and installs the app over HTTPS only (`localhost`
  excepted).
- **A contact** for the OpenStreetMap Foundation, if you want the map. It is sent with each request for a map piece,
  as their [policy](https://operations.osmfoundation.org/policies/vector/) asks of a server that relays them.

Please read the terms of the providers first: [README](../README.md#where-the-data-comes-from).

## The settings

The server reads them from its environment. It refuses to start, and names the variable, when one is missing or
invalid.

| Name | Needed | What it is | Form |
|---|---|---|---|
| `OJP_API_KEY` | Yes | Your key for OJP 2.0 | The string the API manager gives you |
| `DATA_DIR` | Yes | A folder the server can write in, for what it downloads and keeps: about 600 MB at most | `/var/lib/ussa` |
| `APP_PUBLIC_ORIGIN` | For the accesses | The address of your instance, with which the activation links are made | `https://departures.example.ch` |
| `MAP_TILES_CONTACT` | For the map | Your contact for the OpenStreetMap Foundation. Without it, the server asks for no map piece | `mailto:maps@example.ch` |
| `APP_ACCESS_TOKEN` | No | One token shared by several phones. An access per person is better | 32 to 256 letters, digits and `+ / = _ -`, for example from `openssl rand -base64 32` |
| `PORT` | No | The port the server listens on, 3000 by default | `3000` |
| `APP_DEPLOYED` | No | `1` on a server that other people use: the server then refuses `DEBUG_LOG_FILE`. The Docker image sets it | `1` |
| `DEBUG_LOG_FILE` | Never on a server | For a trial on your own computer: a file that receives every exchange, **positions included** | `/tmp/ussa-debug.jsonl` |

Keep the key and the token out of any file you publish.

## With Docker

The repository holds the `Dockerfile`, and publishes no image. Build yours from the tag of a version. `<version>` is
the newest one of [CHANGELOG.md](../CHANGELOG.md), without `v`, here and below:

```bash
git clone --branch v<version> --depth 1 https://github.com/ThomasMayor/ussa.git
cd ussa
docker build --tag ussa:<version> .
```

Create the folder of the data, which belongs to the user of the container:

```bash
sudo install -d -m 700 -o 10001 -g 10001 /var/lib/ussa
```

In a folder of your own, for example `/opt/ussa`, create four files, the two that hold values readable by you alone.

`app.env`, the settings of the server:

```text
OJP_API_KEY=<your key>
DATA_DIR=/var/lib/ussa
APP_PUBLIC_ORIGIN=https://departures.example.ch
MAP_TILES_CONTACT=mailto:maps@example.ch
```

`.env`, the settings of the proxy:

```text
APP_DOMAIN=departures.example.ch
ACME_EMAIL=you@example.ch
```

`docker-compose.yml`:

```yaml
name: ussa

services:
  app:
    image: ussa:<version>
    user: '10001:10001'
    restart: unless-stopped
    init: true
    read_only: true
    tmpfs:
      - /tmp
    volumes:
      - type: bind
        source: /var/lib/ussa
        target: /var/lib/ussa
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    env_file:
      - app.env
    logging:
      driver: json-file
      options:
        max-size: 10m
        max-file: '3'

  proxy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports:
      - '80:80'
      - '443:443'
      - '443:443/udp'
    environment:
      APP_DOMAIN: ${APP_DOMAIN:?}
      ACME_EMAIL: ${ACME_EMAIL:?}
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy-data:/data
    logging:
      driver: json-file
      options:
        max-size: 10m
        max-file: '3'

volumes:
  caddy-data:
```

`Caddyfile`. The server logs no position, no search and no address of a phone; the deletions keep the proxy from
writing them in its place. Keep them if you use another proxy too:

```caddyfile
{
	email {$ACME_EMAIL}
	acme_ca https://acme-v02.api.letsencrypt.org/directory
	log default {
		output stdout
		format filter {
			request>uri delete
			request>headers delete
			request>remote_ip delete
			request>client_ip delete
			request>remote_port delete
			resp_headers delete
			remote delete
		}
	}
}

{$APP_DOMAIN} {
	log {
		output stdout
		format filter {
			request>uri delete
			request>headers delete
			request>remote_ip delete
			request>client_ip delete
			request>remote_port delete
			resp_headers delete
		}
	}
	@mapRequests path /v1/map/* /v1/map-stops
	log_skip @mapRequests
	reverse_proxy app:3000
}
```

Then start it, and look at its health:

```bash
docker compose up --detach
curl https://departures.example.ch/health
```

The first start downloads the list of the stops and the platforms, about 50 MB. `status` says `ok` once they are
there.

## Without Docker

With Node.js 26, from the folder of the repository:

```bash
pnpm install --frozen-lockfile
pnpm --filter @nearby-departures/web build
pnpm --filter @nearby-departures/server build
pnpm --filter @nearby-departures/server start    # reads the settings from the environment
```

For a trial on your own computer, put the settings in a file named `.env` at the root of the repository (Git ignores
it), and run the server and the page each in its terminal. The page is then at `http://localhost:5173`:

```bash
pnpm --filter @nearby-departures/server dev
pnpm --filter @nearby-departures/web dev
```

That trial needs `APP_ACCESS_TOKEN`: the accesses of the next section are made for an `https://` address only. Open
`http://localhost:5173/#token=<APP_ACCESS_TOKEN>` once. The app keeps the token and removes it from the address.

## Letting people in

The server answers only a phone that holds a token. Give each person an access of their own, which you can withdraw
without touching the others. With Docker, from the folder of `docker-compose.yml`:

```bash
docker compose exec app node dist/main.js accesses create --label Anna
docker compose exec app node dist/main.js accesses list
docker compose exec app node dist/main.js accesses withdraw <id>
docker compose exec app node dist/main.js accesses renew <id>
docker compose exec app node dist/main.js accesses end <id> 2027-06-30
```

Without Docker, `node dist/main.js accesses …` does the same from `apps/server`, with the same settings.

`create` draws a QR code in the terminal, which the person scans from inside the app. **That code is the access**:
whoever reads it can use your instance, so never photograph it or send it. The server keeps only a fingerprint of it,
in `accesses.json` in the folder of the data. If that file is lost, each person needs a new link.

## Updating

Build the image of the new tag, change its number in `docker-compose.yml`, and run `docker compose up --detach` again.
The phones take the new version by themselves. Read [CHANGELOG.md](../CHANGELOG.md) first: a version can ask for a new
setting.

Two lists come with the code and are renewed by new versions: the French railway stations around Geneva and the
colours of the TPG lines. Both age at each yearly timetable, in December.

## Limits to know before hosting it for others

- Nothing limits how many requests a client sends. An access token cannot be guessed, but a hostile client can slow
  the server down or stop it, and a person with an access can use up the day's quota of your key for everyone. Give
  accesses to people you trust, and set limits in front of the server if you cannot.
- The server sends no content security policy.
- The map pieces are kept once for everyone. A person with an access can work out, from how the server answers,
  whether someone already looked at an area, and by asking again, roughly when. With very few users, that can point to
  one of them.
- The server's log and the proxy's hold a line per request: its time, its result, its duration, and for the server its
  kind (the proxy leaves the map's requests out). No position, no search, no address of a phone, no token. With the
  files above, each keeps up to 30 MB, whatever its age. With few users, they can tell when someone used the app.
- The folder of the data shows which map areas were viewed, and roughly when.
- The server counts per day what it did, in `totals.json`: no position, no stop, no address and no token. With very
  few users, a count alone can tell that someone used the app that day.

## What you owe to others

- **To the people who use your instance**: the source code of the version they use, at no charge. For an unmodified
  version, the address of its tag in this repository; for a modified one, the address of yours, from a link they find
  in the app (sections 6 and 13 of the [licence](../LICENSE)). Also an honest word on who runs the instance and what
  it keeps.
- **To the author**: the copyright and licence notices kept. For a modified version, another name and another
  identity: [changing-the-identity.md](changing-the-identity.md).
- **To the providers**: their terms, the name of the source visible in the app, and the names your server gives itself
  when it asks them, which that same guide lists.
