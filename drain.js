const {
  SPOTIFY_CLIENT_ID,
  SPOTIFY_CLIENT_SECRET,
  SPOTIFY_REFRESH_TOKEN,
  PLAYLIST_ID,
} = process.env;

const AUTH_URL = ["https://", "accounts.", "spotify", ".com/api/token"].join("");
const API_BASE = ["https://", "api.", "spotify", ".com/v1"].join("");

async function getAccessToken() {
  const res = await fetch(AUTH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization:
        "Basic " +
        Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64"),
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: SPOTIFY_REFRESH_TOKEN,
    }),
  });
  const data = await res.json();
  if (!data.access_token) throw new Error(`Auth failed: ${JSON.stringify(data)}`);
  return data.access_token;
}

async function main() {
  const token = await getAccessToken();
  const headers = { Authorization: `Bearer ${token}` };

  // 1. Fetch last 50 recently played tracks
  const recentRes = await fetch(
    `${API_BASE}/me/player/recently-played?limit=50`,
    { headers }
  );
  const recentData = await recentRes.json();
  const playedUris = new Set(
    (recentData.items || []).map((item) => item.track?.uri).filter(Boolean)
  );

  if (playedUris.size === 0) {
    console.log("No recently played tracks returned.");
    return;
  }

  // 2. Fetch all track URIs currently in the target playlist
  const playlistUris = new Set();
  let nextUrl = `${API_BASE}/playlists/${PLAYLIST_ID}/items?limit=100`;

  while (nextUrl) {
    const plRes = await fetch(nextUrl, { headers });
    const plData = await plRes.json();
    for (const entry of plData.items || []) {
      const uri = entry.item?.uri || entry.track?.uri;
      if (uri) playlistUris.add(uri);
    }
    nextUrl = plData.next;
  }

  // 3. Find overlap and remove from playlist
  const toRemove = [...playedUris]
    .filter((uri) => playlistUris.has(uri))
    .map((uri) => ({ uri }));

  if (toRemove.length === 0) {
    console.log("No played tracks found in playlist.");
    return;
  }

  const delRes = await fetch(
    `${API_BASE}/playlists/${PLAYLIST_ID}/items`,
    {
      method: "DELETE",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ items: toRemove }),
    }
  );

  if (!delRes.ok) {
    throw new Error(`Delete failed (${delRes.status}): ${await delRes.text()}`);
  }
  console.log(`Removed ${toRemove.length} played track(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
