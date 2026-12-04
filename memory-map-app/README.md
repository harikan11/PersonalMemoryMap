# Memory Map

Pin places on a world map, attach photos and a written memory. Data is stored on the server, so it's there whenever you open the app.

## Run locally
```bash
npm install
npm start          # http://localhost:3000
```
Data lives in `./data` (SQLite file `memorymap.db` plus `uploads/` for photos). Back that folder up.

## Config (env vars)
| Var | Purpose |
|---|---|
| `PORT` | Port to listen on (default 3000) |
| `DATA_DIR` | Where the database and photos live. Point it at a persistent disk |
| `APP_PASSWORD` | If set, the whole app asks for a password (any username). Use HTTPS |

## API
- `GET /api/places`: list all
- `POST /api/places`: `{name, lat, lon, date, memory, photos: [dataURL | "/uploads/..."]}`
- `PUT /api/places/:id`: same body. Photos not listed are deleted
- `DELETE /api/places/:id`

## Deploying
This needs a **persistent disk**, because of SQLite and the photos.
- **Easiest:** a small VM (EC2 / Lightsail) running `node server.js` under pm2 or systemd, with Caddy or nginx for HTTPS.
- **Container hosts** (Fly.io, Render, Railway): attach a volume and set `DATA_DIR` to its mount path.
- **AWS-native / serverless:** swap SQLite for DynamoDB and the uploads folder for S3 (presigned PUT URLs from a Lambda). Only `storePhoto` and the SQL in `server.js` need replacing; the frontend stays the same.
