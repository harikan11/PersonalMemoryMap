const $ = id => document.getElementById(id);
const qa = selector => [...document.querySelectorAll(selector)];

const reduce = matchMedia(
  "(prefers-reduced-motion: reduce)"
).matches;

const mobile = () => innerWidth <= 640;
const STORE = "memorymap.places.v1";

const PLACES = [];

let localList = [];

try {
  localList = JSON.parse(
    localStorage.getItem(STORE) || "[]"
  );
} catch {
  localList = [];
}

let all = [];
let view = null;
let current = null;
let markers = [];
let tempMarker = null;
let formOpen = false;
let panelOpen = false;

const normalizeCity = value =>
  value.trim().replace(/\s+/g, " ").toLocaleLowerCase();

const sameCity = (a, b) =>
  normalizeCity(a) === normalizeCity(b);

function reload() {
  all = [
    ...PLACES,
    ...localList.map(place => ({
      ...place,
      local: true
    }))
  ];
}

reload();

/* Soft pink cursor hover */
const canvas = $("grid");
const ctx = canvas.getContext("2d");

let width;
let height;
let hoverX = 0;
let hoverY = 0;
let hoverAlpha = 0;
let hoverTarget = 0;

function resizeCanvas() {
  const scale = devicePixelRatio || 1;

  width = innerWidth;
  height = innerHeight;

  canvas.width = width * scale;
  canvas.height = height * scale;

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
}

resizeCanvas();
addEventListener("resize", resizeCanvas);

addEventListener("pointermove", event => {
  hoverX = event.clientX;
  hoverY = event.clientY;
  hoverTarget = 1;
});

addEventListener("pointerleave", () => {
  hoverTarget = 0;
});

gsap.ticker.add(() => {
  hoverAlpha += (hoverTarget - hoverAlpha) * 0.14;

  ctx.clearRect(0, 0, width, height);

  if (hoverAlpha < 0.01) {
    return;
  }

  const glow = ctx.createRadialGradient(
    hoverX,
    hoverY,
    0,
    hoverX,
    hoverY,
    180
  );

  glow.addColorStop(
    0,
    `rgba(255, 79, 139, ${0.22 * hoverAlpha})`
  );

  glow.addColorStop(
    0.35,
    `rgba(255, 79, 139, ${0.1 * hoverAlpha})`
  );

  glow.addColorStop(
    1,
    "rgba(255, 79, 139, 0)"
  );

  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(hoverX, hoverY, 180, 0, Math.PI * 2);
  ctx.fill();
});

/* Map */
const ease = t => 1 - Math.pow(1 - t, 4);

const map = new maplibregl.Map({
  container: "map",
  style: "https://tiles.openfreemap.org/styles/bright",
  center: [0, 25],
  zoom: 1.5,
  attributionControl: {
    compact: true
  }
});

map.addControl(
  new maplibregl.NavigationControl({
    showCompass: false
  }),
  "top-left"
);

function cities() {
  const groups = {};

  all.forEach(place => {
    const key = normalizeCity(place.city);

    if (!groups[key]) {
      groups[key] = {
        name: place.city.trim().replace(/\s+/g, " "),
        places: []
      };
    }

    groups[key].places.push(place);
  });

  return Object.values(groups);
}

function createMarker(element, lng, lat, data) {
  const wrapper = document.createElement("div");

  wrapper.className = "mk";
  wrapper.append(element);

  const marker = new maplibregl.Marker({
    element: wrapper
  })
    .setLngLat([lng, lat])
    .addTo(map);

  return {
    marker,
    wrapper,
    element,
    ...data
  };
}

function build() {
  markers.forEach(item => item.marker.remove());
  markers = [];

  cities().forEach(city => {
    const button = document.createElement("button");

    button.className = "city";
    button.innerHTML =
      `${city.name}<b>${city.places.length}</b>`;

    button.onclick = () => showCity(city.name);

    const latitude =
      city.places.reduce((sum, place) => sum + place.lat, 0) /
      city.places.length;

    const longitude =
      city.places.reduce((sum, place) => sum + place.lng, 0) /
      city.places.length;

    markers.push(
      createMarker(button, longitude, latitude, {
        kind: "city",
        city: city.name
      })
    );
  });

  all.forEach(place => {
    const button = document.createElement("button");

    button.className = "pin";
    button.setAttribute("aria-label", place.name);

    if (place.photo) {
      button.style.backgroundImage =
        `url("${place.photo}")`;
    }

    button.onclick = () => openPlace(place);

    markers.push(
      createMarker(button, place.lng, place.lat, {
        kind: "pin",
        place,
        city: place.city
      })
    );
  });
}

function ofKind(kind, city) {
  return markers.filter(item =>
    item.kind === kind &&
    (!city || sameCity(item.city, city))
  );
}

function toggle(list, show) {
  const elements = list.map(item => item.element);
  const wrappers = list.map(item => item.wrapper);

  if (show) {
    gsap.set(wrappers, {
      visibility: "visible"
    });

    gsap.fromTo(
      elements,
      {
        scale: 0.3,
        opacity: 0
      },
      {
        scale: 1,
        opacity: 1,
        duration: reduce ? 0 : 0.5,
        stagger: 0.07,
        ease: "back.out(1.7)"
      }
    );
  } else {
    gsap.to(elements, {
      scale: 0.3,
      opacity: 0,
      duration: reduce ? 0 : 0.25,
      onComplete: () => {
        gsap.set(wrappers, {
          visibility: "hidden"
        });
      }
    });
  }
}

/* Panels */
gsap.set(["#panel", "#form"], {
  xPercent: 110
});

function slide(element, show) {
  const direction = mobile()
    ? "yPercent"
    : "xPercent";

  if (show) {
    element.style.visibility = "visible";

    gsap.fromTo(
      element,
      {
        [direction]: 110
      },
      {
        [direction]: 0,
        duration: reduce ? 0 : 0.7,
        ease: "expo.out"
      }
    );
  } else {
    gsap.to(element, {
      [direction]: 110,
      duration: reduce ? 0 : 0.4,
      ease: "power3.in",
      onComplete: () => {
        element.style.visibility = "hidden";
      }
    });
  }
}

function closePanel() {
  if (!panelOpen) {
    return;
  }

  panelOpen = false;
  current = null;
  slide($("panel"), false);
}

function closeForm() {
  if (!formOpen) {
    return;
  }

  formOpen = false;

  slide($("form"), false);
  $("map").classList.remove("pick");

  tempMarker?.remove();
  tempMarker = null;
}

function fit(places, options = {}) {
  if (!places.length) {
    map.jumpTo({
      center: [0, 20],
      zoom: 1.5
    });

    return;
  }

  const bounds = new maplibregl.LngLatBounds();

  places.forEach(place => {
    bounds.extend([place.lng, place.lat]);
  });

  map.fitBounds(bounds, {
    padding: 90,
    duration: reduce ? 0 : 1500,
    easing: ease,
    ...options
  });
}

function showWorld(first = false) {
  closePanel();
  closeForm();

  if (view) {
    toggle(ofKind("pin", view), false);
  }

  view = null;

  $("back").classList.remove("on");

  toggle(ofKind("city"), true);

  fit(all, {
    maxZoom: 6,
    duration: first ? 0 : 1500
  });

  renderChips();
}

function showCity(name) {
  closePanel();

  if (!view) {
    toggle(ofKind("city"), false);
  } else if (!sameCity(view, name)) {
    toggle(ofKind("pin", view), false);
  }

  view = name;

  $("back").classList.add("on");

  toggle(ofKind("pin", name), true);

  fit(
    all.filter(place =>
      sameCity(place.city, name)
    ),
    {
      maxZoom: 14
    }
  );

  renderChips();
}

function openPlace(place) {
  closeForm();

  if (!sameCity(view || "", place.city)) {
    showCity(place.city);
  }

  current = place;

  document.querySelectorAll(".pin")
    .forEach(pin => pin.classList.remove("on"));

  markers
    .find(item => item.place === place)
    ?.element.classList.add("on");

  $("tag").textContent = place.type;
  $("title").textContent = place.name;
  $("addr").textContent =
    place.address || place.city;
  $("entry").textContent = place.entry || "";

  $("date").textContent = new Date(
    place.date
  ).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  $("ph").textContent = place.photo
    ? ""
    : "No photo uploaded";

  $("ph").style.backgroundImage = place.photo
    ? `url("${place.photo}")`
    : "none";

$("del").style.display =
  place.local &&
  document.body.classList.contains("admin")
    ? ""
    : "none";

  panelOpen = true;
  slide($("panel"), true);

  map.flyTo({
    center: [place.lng, place.lat],
    zoom: Math.max(map.getZoom(), 14),
    duration: reduce ? 0 : 1300,
    easing: ease,
    padding: mobile()
      ? {
          bottom: innerHeight * 0.4,
          top: 0,
          left: 0,
          right: 0
        }
      : {
          right: Math.min(420, innerWidth * 0.4),
          top: 0,
          bottom: 0,
          left: 0
        }
  });

  renderChips();
}

function renderChips() {
  const element = $("chips");

  element.innerHTML = "";

  if (view) {
    all
      .filter(place =>
        sameCity(place.city, view)
      )
      .forEach(place => {
        const chip = document.createElement("button");

        chip.className = "chip";
        chip.textContent = place.name;
        chip.onclick = () => openPlace(place);

        element.append(chip);
      });
  } else {
    cities().forEach(city => {
      const chip = document.createElement("button");

      chip.className = "chip";
      chip.textContent =
        `${city.name} · ${city.places.length}`;

      chip.onclick = () => showCity(city.name);

      element.append(chip);
    });
  }

  const cityCount = cities().length;

  $("count").textContent =
    `${all.length} places · ${cityCount} ${
      cityCount === 1 ? "city" : "cities"
    }`;

  $("cityList").innerHTML = cities()
    .map(city => `<option value="${city.name}">`)
    .join("");
}

/* Address geocoding */
async function geocodeAddress() {
  const address = $("addressInput").value.trim();
  const city = $("cityInput").value.trim();

  if (!address) {
    return;
  }

  $("geoStatus").textContent =
    "Finding this place...";

  try {
    const query = encodeURIComponent(
      `${address}${city ? ", " + city : ""}`
    );

    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${query}`
    );

    const results = await response.json();

    if (!results.length) {
      $("geoStatus").textContent =
        "Could not find it. Click the map instead.";
      return;
    }

    const latitude = Number(results[0].lat);
    const longitude = Number(results[0].lon);

    $("latInput").value =
      latitude.toFixed(5);

    $("lngInput").value =
      longitude.toFixed(5);

    tempMarker?.remove();

    tempMarker = new maplibregl.Marker({
      color: "#ff4f8b"
    })
      .setLngLat([longitude, latitude])
      .addTo(map);

    map.flyTo({
      center: [longitude, latitude],
      zoom: 14,
      duration: reduce ? 0 : 900
    });

    $("geoStatus").textContent =
      "Coordinates filled automatically.";
  } catch {
    $("geoStatus").textContent =
      "Could not look up the address. Click the map instead.";
  }
}

$("addressInput").addEventListener(
  "blur",
  geocodeAddress
);

$("addressInput").addEventListener(
  "keydown",
  event => {
    if (event.key === "Enter") {
      event.preventDefault();
      geocodeAddress();
    }
  }
);

/* Add places */
$("addBtn").onclick = () => {
  if (!document.body.classList.contains("admin")) {
    return;
  }

  closePanel();

  formOpen = true;

  slide($("form"), true);
  $("map").classList.add("pick");

  if (!$("placeForm").date.value) {
    $("placeForm").date.value =
      new Date().toISOString().slice(0, 10);
  }

  if (view && !$("cityInput").value) {
    $("cityInput").value = view;
  }
};

map.on("click", event => {
  if (!formOpen) {
    return;
  }

  $("latInput").value =
    event.lngLat.lat.toFixed(5);

  $("lngInput").value =
    event.lngLat.lng.toFixed(5);

  $("geoStatus").textContent =
    "Location selected from the map.";

  tempMarker?.remove();

  tempMarker = new maplibregl.Marker({
    color: "#ff4f8b"
  })
    .setLngLat(event.lngLat)
    .addTo(map);
});

function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;

    reader.readAsDataURL(file);
  });
}

$("photoFile").onchange = () => {
  const file = $("photoFile").files[0];

  if (!file) {
    return;
  }

  $("photoPreview").textContent = file.name;

  $("photoPreview").style.backgroundImage =
    `url("${URL.createObjectURL(file)}")`;
};

$("placeForm").onsubmit = async event => {
  event.preventDefault();

  const data = Object.fromEntries(
    new FormData(event.target)
  );

  const file = $("photoFile").files[0];

  if (!file) {
    alert("Choose a photo for this memory.");
    return;
  }

  const place = {
    id: Date.now(),
    city: data.city.trim().replace(/\s+/g, " "),
    name: data.name.trim(),
    type: data.type,
    date: data.date,
    address: data.address.trim(),
    lat: Number(data.lat),
    lng: Number(data.lng),
    photo: await fileToDataURL(file),
    entry: data.entry.trim()
  };

  if (
    Number.isNaN(place.lat) ||
    Number.isNaN(place.lng)
  ) {
    alert("Enter an address or click the map.");
    return;
  }

  localList.push(place);

  localStorage.setItem(
    STORE,
    JSON.stringify(localList)
  );

  event.target.reset();

  $("photoPreview").textContent =
    "Choose a photo for this memory";

  $("photoPreview").style.backgroundImage =
    "none";

  closeForm();

  reload();
  build();

  showWorld(true);
  showCity(place.city);

  setTimeout(() => {
    openPlace(
      all.find(item => item.id === place.id)
    );
  }, 900);
};

/* Delete local places */
$("del").onclick = () => {
  if (
  !current?.local ||
  !document.body.classList.contains("admin") ||
  !confirm("Delete this place?")
) {
  return;
}

  localList = localList.filter(
    place => place.id !== current.id
  );

  localStorage.setItem(
    STORE,
    JSON.stringify(localList)
  );

  reload();
  build();
  showWorld(true);
};

$("back").onclick = showWorld;
$("closePanel").onclick = closePanel;
$("closeForm").onclick = closeForm;

addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closePanel();
    closeForm();
  }
});

map.once("load", () => {
  build();
  showWorld(true);
});


window.makeHash = sha256;

async function unlockAdmin() {
 if (
  ADMIN_HASH ===
  "251206bf80768020544383270c95af13d2bb07b3cf45f23393f8ffad4419f65f"
) {
  alert("Set ADMIN_HASH in script.js first.");
  return;
}

  const password = prompt("Owner password:");

  if (
    password &&
    await sha256(password) === ADMIN_HASH
  ) {
    sessionStorage.setItem(
      "memorymap-admin",
      "1"
    );

    document.body.classList.add("admin");
  } else {
    alert("Incorrect password.");
  }
}

if (
  sessionStorage.getItem("memorymap-admin") === "1"
) {
  document.body.classList.add("admin");
}

if (location.hash === "#admin") {
  unlockAdmin();
}

addEventListener("hashchange", () => {
  if (location.hash === "#admin") {
    unlockAdmin();
  }
});

const ADMIN_HASH =
  "251206bf80768020544383270c95af13d2bb07b3cf45f23393f8ffad4419f65f";

async function sha256(value) {
  const buffer = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );

  return [...new Uint8Array(buffer)]
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function unlockAdmin() {
  const password = prompt("Owner password:");

  if (!password) {
    return;
  }

  const enteredHash = await sha256(password);

  if (enteredHash !== ADMIN_HASH) {
    alert("Incorrect password.");
    return;
  }

  sessionStorage.setItem("memorymap-admin", "1");
  document.body.classList.add("admin");

  if (current) {
    openPlace(current);
  }
}

if (
  sessionStorage.getItem("memorymap-admin") === "1"
) {
  document.body.classList.add("admin");
}

if (location.hash === "#admin") {
  if (
    sessionStorage.getItem("memorymap-admin") !== "1"
  ) {
    unlockAdmin();
  }
}

addEventListener("hashchange", () => {
  if (location.hash === "#admin") {
    unlockAdmin();
  }
});