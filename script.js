const API_KEY = 'e586161618b3e555010e527cd3e6bece';

// 1. APP STATE
let USERNAME = localStorage.getItem('lastfm_user');
let globalTrackPool = [];
let currentAudio = null;
let currentBtn = null;

// 2. RENDERING LOGIC
function createTrackHTML(track, showTime = false) {
  const timeStr = (showTime && track.date) ? track.date['#text'].split(', ')[1] : '';
  // Fix: Some API endpoints use .name, others use ['#text']
  const artistName = track.artist['#text'] || track.artist.name;
  const trackName = track.name;
  let imageUrl = (track.image && track.image.length > 1) ? track.image[1]['#text'] : '';

  const imageHTML = imageUrl 
    ? `<img src="${imageUrl}" style="width: 40px; height: 40px; border-radius: 50%; object-fit: cover;">`
    : `<div style="width: 40px; height: 40px; background: #ddd; border-radius: 50%;"></div>`;

  return `
    <li class="track-item">
      <div class="image-container" onclick="playPreview(this, '${encodeURIComponent(artistName)}', '${encodeURIComponent(trackName)}')">
        ${imageHTML}
        <button class="play-btn">▶</button>
      </div>
      <div class="track-info">
        <p class="track-title">${trackName}</p>
        <p class="track-artist">${artistName}</p>
      </div>
      ${showTime ? `<span class="track-time">${timeStr}</span>` : ''}
      <span class="chevron">›</span>
    </li>
  `;
}

// 3. AUDIO PREVIEW (iTunes API)
async function playPreview(container, artist, track) {
  const btn = container.querySelector('.play-btn');
  if (currentAudio && currentBtn === btn) { currentAudio.pause(); resetAudioUI(); return; }
  if (currentAudio) { currentAudio.pause(); resetAudioUI(); }

  try {
    const res = await fetch(`https://itunes.apple.com/search?term=${artist}+${track}&limit=1&entity=musicTrack`);
    const data = await res.json();
    if (data.results.length > 0) {
      currentAudio = new Audio(data.results[0].previewUrl);
      currentBtn = btn;
      currentAudio.play();
      btn.innerText = "||";
      btn.classList.add('playing');
      currentAudio.onended = resetAudioUI;
    } else {
      console.log("No preview available for this track.");
    }
  } catch (e) { console.error("Audio error", e); }
}

function resetAudioUI() {
  if (currentBtn) { currentBtn.innerText = "▶"; currentBtn.classList.remove('playing'); }
  currentAudio = null; currentBtn = null;
}

// 4. DATA FETCHING & ERROR HANDLING
async function fetchArtAndRender(tracksToRender, targetId) {
  const tracksWithArt = await Promise.all(tracksToRender.map(async (track) => {
    if (track.hasRealArtFetched) return track;
    try {
      const artistQuery = track.artist.name || track.artist['#text'];
      const res = await fetch(`https://ws.audioscrobbler.com/2.0/?method=track.getInfo&api_key=${API_KEY}&artist=${encodeURIComponent(artistQuery)}&track=${encodeURIComponent(track.name)}&format=json`);
      const data = await res.json();
      if (data.track?.album?.image) track.image = data.track.album.image;
      track.hasRealArtFetched = true; 
    } catch (e) { }
    return track; 
  }));

  // FIXED: Only show time for the Recent History Modal (Green), not Suggested (Blue)
  const shouldShowTime = (targetId === 'modal-track-list');
  
  document.getElementById(targetId).innerHTML = tracksWithArt.map(t => createTrackHTML(t, shouldShowTime)).join('');
}

async function loadDashboardData() {
  if (!USERNAME) return;
  
  try {
    const recentRes = await fetch(`https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks&user=${USERNAME}&api_key=${API_KEY}&format=json&limit=50`);
    const recentData = await recentRes.json();
    
    if (recentData.error) {
       let msg = recentData.message;
       if (recentData.error === 4) msg = "This profile is private. Try another user!";
       alert("Last.fm Error: " + msg);
       document.getElementById('settings-modal').style.display = "block";
       return;
    }

    const tracks = recentData.recenttracks.track || [];
    const historical = tracks.filter(t => !(t['@attr']?.nowplaying));
    const nowPlaying = tracks.filter(t => t['@attr']?.nowplaying);

    document.getElementById('now-playing-list').innerHTML = nowPlaying.map(t => createTrackHTML(t)).join('');
    document.getElementById('recently-played-list').innerHTML = historical.slice(0, 5).map(t => createTrackHTML(t, true)).join('');
    document.getElementById('modal-track-list').innerHTML = historical.map(t => createTrackHTML(t, true)).join('');

    // --- TOTAL RANDOMIZATION LOGIC (Blue Section) ---
    const randomPage = Math.floor(Math.random() * 8) + 1;
    const topTracksPromise = fetch(`https://ws.audioscrobbler.com/2.0/?method=user.gettoptracks&user=${USERNAME}&api_key=${API_KEY}&format=json&limit=100&page=${randomPage}`).then(r => r.json());
    const lovedTracksPromise = fetch(`https://ws.audioscrobbler.com/2.0/?method=user.getlovedtracks&user=${USERNAME}&api_key=${API_KEY}&format=json&limit=50`).then(r => r.json());

    const [topData, lovedData] = await Promise.all([topTracksPromise, lovedTracksPromise]);

    let combinedPool = [];
    if (topData.toptracks?.track) combinedPool = combinedPool.concat(topData.toptracks.track);
    if (lovedData.lovedtracks?.track) combinedPool = combinedPool.concat(lovedData.lovedtracks.track);

    globalTrackPool = combinedPool.sort(() => 0.5 - Math.random());
    
    await fetchArtAndRender(globalTrackPool.slice(0, 5), 'suggested-list');
    await fetchArtAndRender(globalTrackPool, 'modal-suggested-list');

  } catch (e) { 
    console.error("Critical Error:", e);
  }
}

// 5. USER CONTROLS
const settingsModal = document.getElementById('settings-modal');
const usernameInput = document.getElementById('username-input');

function initializeApp() {
  if (!USERNAME) { settingsModal.style.display = "block"; } 
  else { loadDashboardData(); }
}

document.getElementById('save-username').onclick = () => {
  const val = usernameInput.value.trim();
  if (val) {
    localStorage.setItem('lastfm_user', val);
    USERNAME = val;
    settingsModal.style.display = "none";
    loadDashboardData();
  }
};

document.getElementById('open-settings').onclick = () => settingsModal.style.display = "block";

// 6. MODAL NAVIGATION
const hModal = document.getElementById("history-modal");
const sModal = document.getElementById("suggested-modal");

document.getElementById("all-songs-btn").onclick = () => hModal.style.display = "block";
document.getElementById("close-modal").onclick = () => hModal.style.display = "none";
document.getElementById("all-suggested-btn").onclick = () => sModal.style.display = "block";
document.getElementById("close-suggested-modal").onclick = () => sModal.style.display = "none";

window.onclick = (e) => {
  if (e.target == hModal) hModal.style.display = "none";
  if (e.target == sModal) sModal.style.display = "none";
  if (e.target == settingsModal) settingsModal.style.display = "none";
}

// 7. SEARCH FILTER
document.getElementById('suggested-search').addEventListener('input', async (e) => {
  const term = e.target.value.toLowerCase();
  const btn = document.getElementById('all-suggested-btn');
  if (!term) {
    await fetchArtAndRender(globalTrackPool.slice(0, 5), 'suggested-list');
    btn.style.display = 'block';
    return;
  }
  btn.style.display = 'none';
  const filtered = globalTrackPool.filter(t => 
    t.name.toLowerCase().includes(term) || 
    (t.artist.name || t.artist['#text']).toLowerCase().includes(term)
  );
  await fetchArtAndRender(filtered.slice(0, 20), 'suggested-list');
});

initializeApp();