/* BMAS NVL72 — 3D L0 Molecular Topology: POD CORE Black Hole, Hold-to-Pin, Zero-G Gravity & 15-Subnet Cap */
(function () {
  "use strict";

  let viewMode = "grid"; // "grid" | "molecule"
  let focusedSubnet = null;
  let cachedRacks = [];
  let cachedInterfaces = [];
  let topoNuclei = [];
  let topoNodes = [];
  let hoverItem = null;
  let animFrame = null;
  let pollTimer = null;
  let pulsePhase = 0;

  // Persistent 3D physics state per subnet nucleus: { x, y, z, vx, vy, vz, pinned }
  const nucleusPhys = new Map();
  let lastDragEndTs = 0;
  const RECLUSTER_DELAY_MS = 15000; // 15s after nucleus drag before gravity pulls back
  const CORE_RETURN_DELAY_MS = 30000; // 30s after POD CORE drag before returning to (0,0,0)
  const PIN_HOLD_MS = 2500;         // Hold steady 2.5s while dragging a nucleus to pin
  const EQUILIBRIUM_DIST = 195;     // ~5 cm default separation between molecule nuclei
  const MAX_POD_SUBNETS = 15;       // Enterprise Pod SKU cap (150 racks / 15 subnets)

  // Draggable POD CORE (Mini Black Hole) gravity anchor
  const podCore = {
    type: "pod_core",
    x3: 0, y3: 0, z3: 0,
    vx: 0, vy: 0, vz: 0,
    r: 22,
    lastDragEndTs: 0,
    _p: null,
    _sr: 22,
  };

  // === BMAS QUANTUM REALM / WORLD TOPOLOGY STATE ===
  let spaceMode = "void";      // "void" (Quantum Realm) | "world" (World)
  let viewLevel = "L0";        // "L0" (Global) | "L1" (Inside Data Center)
  let activeSite = null;
  let selectedSite = null;
  let targetRotX = null, targetRotY = null;
  let worldAlpha = 0.0;
  let worldGlideStartTs = 0;
  let globeMorph = 0.0;
  let lastWorldInteractTs = 0;

  // Load local air-gapped Natural Earth 110m vector coastlines
  fetch("/js/world_110m.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (Array.isArray(data) && data.length > 10) {
        CONTINENT_LATLON = data;
      }
    })
    .catch(() => {});

  const WORLD_GLIDE_MS = 3200;
  const MAX_BH_SPEED = 0.42;
  const BH_HALO_DIST = 340;
  const GLOBE_RADIUS = 255;
  const GLOBE_UNFOLD_MS = 3000;

  let CONTINENT_LATLON = [
    {
      name: "NORTH AMERICA", centralLon: -100,
      coords: [
        [71,-156],[70,-140],[60,-148],[55,-163],[58,-136],[50,-127],[48,-124],
        [38,-123],[34,-120],[32,-117],[24,-110],[20,-105],[16,-95],[21,-87],
        [15,-84],[9,-79],[10,-84],[18,-88],[22,-91],[26,-97],[29,-95],[29,-89],
        [25,-81],[30,-81],[35,-76],[40,-74],[42,-70],[45,-67],[49,-66],[52,-56],
        [58,-64],[62,-78],[66,-83],[63,-90],[58,-94],[52,-79],[55,-78],[60,-65],
        [68,-68],[73,-80],[75,-95],[72,-125],[70,-140]
      ]
    },
    {
      name: "SOUTH AMERICA", centralLon: -60,
      coords: [
        [12,-72],[10,-62],[5,-52],[0,-50],[-5,-35],[-13,-39],[-23,-43],
        [-33,-53],[-41,-62],[-50,-69],[-55,-67],[-53,-74],[-42,-74],[-30,-71],
        [-18,-70],[-4,-81],[2,-79],[8,-77]
      ]
    },
    {
      name: "EUROPE & AFRICA", centralLon: 15,
      coords: [
        [36,-9],[43,-9],[44,-1],[48,-5],[51,2],[54,8],[58,10],[61,5],[65,12],
        [70,20],[71,28],[65,40],[55,38],[46,31],[44,28],[41,29],[37,22],[39,19],
        [41,16],[45,13],[40,18],[37,15],[43,11],[43,5],[36,-5],
        [35,-6],[37,10],[32,20],[31,32],[22,37],[12,44],[11,51],[2,41],[-11,40],
        [-20,35],[-26,33],[-34,26],[-34,18],[-25,15],[-15,12],[-5,9],[4,6],
        [5,-4],[8,-13],[15,-17],[21,-17],[28,-13]
      ]
    },
    {
      name: "ASIA & JAPAN", centralLon: 100,
      coords: [
        [71,40],[73,70],[76,105],[70,135],[66,170],[60,162],[53,141],[43,131],
        [40,124],[35,126],[35,129],[38,121],[31,122],[23,114],[21,108],[12,109],
        [9,105],[1,104],[14,98],[22,91],[19,85],[10,80],[8,77],[19,73],[24,68],
        [27,56],[30,48],[41,49],[45,40],[42,29],[36,36],[37,27],
        [33,131],[35,136],[36,140],[41,141],[39,139],[35,133]
      ]
    },
    {
      name: "AUSTRALIA", centralLon: 135,
      coords: [
        [-12,131],[-11,136],[-17,140],[-11,142],[-16,146],[-24,152],[-28,153],
        [-35,150],[-38,146],[-38,140],[-35,136],[-32,133],[-34,115],[-26,113],
        [-21,114],[-15,124],[-12,131]
      ]
    }
  ];

  function latLonToWorldFlat(lat, lon, centralLon) {
    let dLon = lon - centralLon;
    while (dLon > 180) dLon -= 360;
    while (dLon < -180) dLon += 360;
    const latRad = (lat * Math.PI) / 180;
    const peelTaper = Math.max(0.62, Math.cos(latRad * 0.55));
    const lobeCenterX = centralLon * 4.2;
    const x = lobeCenterX + dLon * 3.9 * peelTaper;
    const z = lat * 4.4;
    return [x, z];
  }

  function latLonToSphere(lat, lon, r = GLOBE_RADIUS) {
    const phi = (lat * Math.PI) / 180;
    const lam = (lon * Math.PI) / 180;
    return [
      r * Math.cos(phi) * Math.sin(lam),
      -r * Math.sin(phi),
      -r * Math.cos(phi) * Math.cos(lam)
    ];
  }

  function getMorphedPoint(lat, lon, centralLon, flatY, sphereR) {
    const [fx, fz] = latLonToWorldFlat(lat, lon, centralLon);
    const [sx, sy, sz] = latLonToSphere(lat, lon, sphereR);
    const m = globeMorph;
    return {
      x: fx + (sx - fx) * m,
      y: flatY + (sy - flatY) * m,
      z: fz + (sz - fz) * m
    };
  }

  function geoAnchor(lat, lon, centralLon) {
    const [x, z] = latLonToWorldFlat(lat, lon, centralLon);
    return { x, y: -14, z, lat, lon, centralLon };
  }

  podCore.siteName = "VENTURA, CA • RTX3070";
  podCore.worldPos = geoAnchor(34.28, -119.29, -100);
  podCore.glideFrom = { x: 0, y: 0, z: 0 };

  const peerBlackHoles = [
    { id: "japan", siteName: "JAPAN • GB200", x3:  360, y3: -70, z3: -150, vx: -0.18, vy:  0.10, vz:  0.20, r: 16, worldPos: geoAnchor(36.2, 138.2, 100), glideFrom: { x:  360, y: -70, z: -150 }, color: "#a78bfa" },
    { id: "italy", siteName: "ITALY • GB300", x3: -220, y3: 110, z3:  180, vx:  0.20, vy: -0.09, vz: -0.16, r: 16, worldPos: geoAnchor(41.9,  12.5,  15), glideFrom: { x: -220, y: 110, z:  180 }, color: "#00e676" }
  ];

  const ENTANGLEMENT_PAIRS = [
    ["podCore", "japan"],
    ["japan", "italy"],
    ["italy", "podCore"]
  ];

  function getSiteById(id) {
    return id === "podCore" ? podCore : peerBlackHoles.find((b) => b.id === id);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function updateBreadcrumbs() {
    const bar = document.getElementById("l0-breadcrumb");
    if (!bar) return;
    bar.style.display = (viewMode === "molecule" && viewLevel === "L1") ? "flex" : "none";
  }

  function enterSiteL1(site) {
    viewLevel = "L1";
    activeSite = site;
    selectedSite = null;
    targetRotX = null; targetRotY = null;
    focusedSubnet = null;
    podCore.x3 = 0; podCore.y3 = 0; podCore.z3 = 0;
    podCore.vx = 0; podCore.vy = 0; podCore.vz = 0;
    const subCount = new Set(cachedRacks.map((r) => r.subnet)).size;
    rotX = 0.32; rotY = -0.28; rotZ = 0.0;
    camZoom = subCount >= 12 ? 0.78 : (subCount >= 6 ? 0.92 : 1.0);
    updateBreadcrumbs();
  }

  function exitToGlobalL0() {
    viewLevel = "L0";
    activeSite = null;
    selectedSite = null;
    targetRotX = null; targetRotY = null;
    focusedSubnet = null;
    updateBreadcrumbs();
    if (spaceMode === "world") {
      worldGlideStartTs = Date.now();
      rotX = 1.05; rotY = 0.0; rotZ = 0.0; camZoom = 1.05;
    } else {
      rotX = 0.32; rotY = -0.28; rotZ = 0.0; camZoom = 1.0;
    }
  }

  function setSpaceMode(mode) {
    if (viewLevel === "L1") exitToGlobalL0();
    spaceMode = mode;
    const btnVoid = document.getElementById("btn-space-void");
    const btnWorld = document.getElementById("btn-space-world");
    if (btnVoid) {
      btnVoid.style.borderColor = mode === "void" ? "#00e5ff" : "";
      btnVoid.style.color = mode === "void" ? "#00e5ff" : "";
    }
    if (btnWorld) {
      btnWorld.style.borderColor = mode === "world" ? "#00e5ff" : "";
      btnWorld.style.color = mode === "world" ? "#00e5ff" : "";
    }
    if (mode === "world") {
      worldGlideStartTs = Date.now();
      rotX = 1.05; rotY = 0.0; rotZ = 0.0; camZoom = 1.05;
      podCore.glideFrom = { x: podCore.x3, y: podCore.y3, z: podCore.z3 };
      peerBlackHoles.forEach((b) => { b.glideFrom = { x: b.x3, y: b.y3, z: b.z3 }; });
    } else {
      selectedSite = null;
      targetRotX = null; targetRotY = null;
      peerBlackHoles.forEach((b, idx) => {
        const ang = idx * 2.1 + pulsePhase * 0.2;
        b.vx = Math.cos(ang) * 0.24;
        b.vy = Math.sin(ang * 1.3) * 0.14;
        b.vz = Math.sin(ang) * 0.24;
      });
    }
  }

  // 3D Camera state (radians + zoom)
  let rotX = 0.32;
  let rotY = -0.28;
  let rotZ = 0.0;
  let camZoom = 1.0;

  // Drag & Hold-to-Pin state
  let isDragging = false;
  let dragMode = "orbit"; // "orbit" | "roll" | "nucleus" | "electron" | "pod_core"
  let dragTarget = null;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let dragDistance = 0;
  let holdStillStartTs = 0;
  let pinProgress = 0; // 0..1
  let justPinnedThisDrag = false;

  const SUBNET_PALETTE = [
    "#00e5ff", "#00e676", "#ffb703", "#a78bfa", "#38bdf8", "#fb923c"
  ];
  const FAULT_RED = "#ff2a55";

  function deriveSubnet(ip) {
    if (!ip || ip === "SANDBOX-TWIN") return "SANDBOX-TWIN";
    const m = String(ip).trim().match(/^(\d+\.\d+\.\d+)\.\d+$/);
    if (m) return `${m[1]}.0/24`;
    if (String(ip).includes(":")) return "IPv6-FABRIC";
    return String(ip);
  }

  function detectFaultsFromSnapshot(snap) {
    if (!snap || typeof snap !== "object") return { hasFault: false, faultCount: 0, summary: "" };
    let faultCount = 0;
    let reasons = [];

    const checkList = (arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((item) => {
        const st = String(item.status || item.state || item.health || "").toUpperCase();
        if (/(FAULT|FAIL|CRIT|ERROR|DOWN|DRAIN|XID|OFFLINE|DEGRADED)/.test(st)) {
          faultCount++;
          if (reasons.length < 2) reasons.push(item.tray_id || item.hostname || item.name || st);
        }
      });
    };

    checkList(snap.trays);
    checkList(snap.compute_trays);
    checkList(snap.nodes);
    if (snap.twin) {
      checkList(snap.twin.trays);
      checkList(snap.twin.upper_trays);
      checkList(snap.twin.lower_trays);
    }
    if (Array.isArray(snap.active_faults) && snap.active_faults.length > 0) {
      faultCount = Math.max(faultCount, snap.active_faults.length);
      reasons.push(String(snap.active_faults[0].fault_type || snap.active_faults[0]));
    }
    const overall = String(snap.health || snap.status || snap.rack_health || "").toUpperCase();
    if (faultCount === 0 && /(FAULT|CRIT|DEGRADED|ERROR)/.test(overall)) {
      faultCount = 1;
      reasons.push(overall);
    }

    return {
      hasFault: faultCount > 0,
      faultCount,
      summary: reasons.length ? reasons.join(", ") : (faultCount ? `${faultCount} ACTIVE FAULT(S)` : ""),
    };
  }

  async function fetchTopologyData() {
    const baseRacks = [
      { rack_id: "GB200", label: "GB200 NVL72", host_ip: "SANDBOX-TWIN", bmc_ip: "—", gpu_model: "72x NVIDIA B200", oob_vlan: "TWIN-SIM" },
      { rack_id: "GB300", label: "GB300 NVL72", host_ip: "SANDBOX-TWIN", bmc_ip: "—", gpu_model: "72x NVIDIA B300", oob_vlan: "TWIN-SIM" },
    ];

    let customRacks = [];
    let registries = [];
    let interfaces = [];

    try {
      const r = await fetch("/api/v1/racks");
      // Live-sync World Map Black Holes from MariaDB/racks.json site coordinates
      try {
        const rClone = r.clone();
        const rJson = await rClone.json();
        const liveRacks = rJson.racks || [];
        liveRacks.forEach((rk) => {
          if (typeof rk.lat !== "number" || typeof rk.lon !== "number") return;
          const rid = (rk.rack_id || "").toUpperCase();
          const cLon = typeof rk.central_lon === "number" ? rk.central_lon : rk.lon;
          const newPos = geoAnchor(rk.lat, rk.lon, cLon);
          const lbl = `${rk.site_name || "SITE"} • ${rk.label || rid}`;
          if (rid.includes("3070") || rid.includes("VENTURA")) {
            podCore.siteName = lbl;
            podCore.worldPos = newPos;
          } else if (rid.includes("GB200")) {
            const jp = peerBlackHoles.find((b) => b.id === "japan");
            if (jp) { jp.siteName = lbl; jp.worldPos = newPos; }
          } else if (rid.includes("GB300")) {
            const it = peerBlackHoles.find((b) => b.id === "italy");
            if (it) { it.siteName = lbl; it.worldPos = newPos; }
          } else {
            let peer = peerBlackHoles.find((b) => b.id === rid);
            if (!peer) {
              peer = { id: rid, siteName: lbl, x3: 0, y3: 0, z3: 0, vx: 0.18, vy: 0.08, vz: -0.16, r: 15, worldPos: newPos, glideFrom: { x: 0, y: 0, z: 0 }, color: "#ffb703" };
              peerBlackHoles.push(peer);
              ENTANGLEMENT_PAIRS.push(["podCore", rid]);
            } else {
              peer.siteName = lbl;
              peer.worldPos = newPos;
            }
          }
        });
      } catch (_) {}
      if (r.ok) {
        const d = await r.json();
        customRacks = (d.racks || []).map((x) => ({
          rack_id: x.rack_id,
          label: x.rack_id,
          host_ip: x.host_ip || "UNKNOWN",
          bmc_ip: x.bmc_ip || "—",
          gpu_model: x.gpu_model || "LIVE GPU NODE",
          oob_vlan: x.oob_vlan || "",
        }));
      }
    } catch (_) {}

    try {
      const r = await fetch("/api/v1/discovery/registries");
      if (r.ok) {
        const d = await r.json();
        registries = d.bmc_registry || d.bmcs || [];
      }
    } catch (_) {}

    try {
      const r = await fetch("/api/v1/discovery/interfaces");
      if (r.ok) {
        const d = await r.json();
        interfaces = d.interfaces || d || [];
      }
    } catch (_) {}

    const vlanByRack = {};
    if (Array.isArray(registries)) {
      registries.forEach((b) => {
        if (b.rack_id && b.oob_vlan) vlanByRack[b.rack_id] = b.oob_vlan;
      });
    }

    const combined = [...baseRacks, ...customRacks].map((rk) => ({
      ...rk,
      subnet: deriveSubnet(rk.host_ip),
      oob_vlan: rk.oob_vlan || vlanByRack[rk.rack_id] || "DEFAULT",
      hasFault: false,
      faultCount: 0,
      faultSummary: "",
    }));

    await Promise.all(
      combined.map(async (rk) => {
        try {
          const r = await fetch(`/api/v1/cluster/unified?platform=${encodeURIComponent(rk.rack_id)}`);
          if (r.ok) {
            const snap = await r.json();
            const isSandboxSnap = String(snap.scheduler || snap.mode || "").toLowerCase() === "sandbox"
              || (String(snap.platform || "").toUpperCase() === "GB200" && rk.host_ip !== "SANDBOX-TWIN");
            if (rk.host_ip !== "SANDBOX-TWIN" && isSandboxSnap) {
              rk.hasFault = false;
              rk.faultCount = 0;
              rk.faultSummary = "";
            } else {
              const f = detectFaultsFromSnapshot(snap);
              rk.hasFault = f.hasFault;
              rk.faultCount = f.faultCount;
              rk.faultSummary = f.summary;
            }
          }
        } catch (_) {}
      })
    );

    cachedRacks = combined;
    cachedInterfaces = Array.isArray(interfaces) ? interfaces : [];
    return { allRacks: cachedRacks, interfaces: cachedInterfaces };
  }

  function build3DTopology(allRacks) {
    const prevSpring = new Map();
    topoNodes.forEach((n) => {
      prevSpring.set(n.rack.rack_id, {
        ox: n.ox || 0, oy: n.oy || 0, oz: n.oz || 0,
        vx: n.vx || 0, vy: n.vy || 0, vz: n.vz || 0,
        orbitAngle: n.orbitAngle
      });
    });

    const groups = new Map();
    allRacks.forEach((rk) => {
      if (focusedSubnet && rk.subnet !== focusedSubnet) return;
      if (!groups.has(rk.subnet)) groups.set(rk.subnet, []);
      groups.get(rk.subnet).push(rk);
    });

    const keys = Array.from(groups.keys());
    const nGroups = Math.max(1, keys.length);
    const initR = nGroups === 1 ? 0 : EQUILIBRIUM_DIST * 0.52;

    topoNuclei = [];
    topoNodes = [];

    keys.forEach((subnet, gi) => {
      const angle = (gi / nGroups) * Math.PI * 2;
      let phys = nucleusPhys.get(subnet);
      if (!phys) {
        if (nGroups === 1) {
          phys = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, pinned: false, targetR: 0 };
        } else if (nGroups === 2) {
          const sign = gi === 0 ? -1 : 1;
          const tR = 145;
          phys = { x: podCore.x3 + sign * tR, y: podCore.y3 + sign * 24, z: podCore.z3, vx: 0, vy: 0, vz: 0, pinned: false, targetR: tR };
        } else {
          const tierMultipliers = nGroups >= 10
            ? [0.78, 1.28, 1.78, 1.02, 1.55]
            : [0.82, 1.25, 1.62];
          const baseR = nGroups >= 10 ? 275 : 210;
          const tR = baseR * tierMultipliers[gi % tierMultipliers.length];
          const a = (gi / nGroups) * Math.PI * 2 + (gi % 3) * 0.18;
          const elev = ((gi % 5) - 2) * (nGroups >= 10 ? 68 : 42);
          phys = {
            x: podCore.x3 + Math.cos(a) * tR,
            y: podCore.y3 + Math.sin(a) * (tR * 0.72),
            z: podCore.z3 + elev,
            vx: 0, vy: 0, vz: 0, pinned: false, targetR: tR,
          };
        }
        nucleusPhys.set(subnet, phys);
      }

      const nx = focusedSubnet ? 0 : phys.x;
      const ny = focusedSubnet ? 0 : phys.y;
      const nz = focusedSubnet ? 0 : phys.z;
      const baseColor = SUBNET_PALETTE[gi % SUBNET_PALETTE.length];
      const members = groups.get(subnet);
      const subnetFaults = members.reduce((acc, m) => acc + (m.faultCount || 0), 0);

      const nucleus = {
        type: "nucleus",
        subnet,
        count: members.length,
        hasFault: subnetFaults > 0,
        faultCount: subnetFaults,
        x3: nx,
        y3: ny,
        z3: nz,
        phys,
        r: focusedSubnet ? 34 : 26,
        orbitR: focusedSubnet ? 150 : 88,
        tiltX: 0.45 + gi * 0.45,
        orbitSpeed: (gi % 2 === 0 ? 1 : -1) * 0.0045,
        color: subnetFaults > 0 ? FAULT_RED : baseColor,
        baseColor,
      };
      topoNuclei.push(nucleus);

      members.forEach((rk, mi) => {
        const baseAngle = (mi / Math.max(1, members.length)) * Math.PI * 2 + 0.4;
        const sp = prevSpring.get(rk.rack_id) || { ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, orbitAngle: baseAngle };
        const mAngle = sp.orbitAngle !== undefined ? sp.orbitAngle : baseAngle;
        const relX = Math.cos(mAngle) * nucleus.orbitR;
        const relY = Math.sin(mAngle) * nucleus.orbitR * Math.cos(nucleus.tiltX);
        const relZ = Math.sin(mAngle) * nucleus.orbitR * Math.sin(nucleus.tiltX);

        topoNodes.push({
          type: "rack",
          rack: rk,
          parent: nucleus,
          orbitAngle: mAngle,
          relX, relY, relZ,
          ox: sp.ox, oy: sp.oy, oz: sp.oz,
          vx: sp.vx, vy: sp.vy, vz: sp.vz,
          x3: nx + relX + sp.ox,
          y3: ny + relY + sp.oy,
          z3: nz + relZ + sp.oz,
          r: focusedSubnet ? 21 : 15,
          color: rk.hasFault ? FAULT_RED : baseColor,
        });
      });
    });
  }

  function project3D(x, y, z, W, H) {
    const cy = Math.cos(rotY), sy = Math.sin(rotY);
    let x1 = x * cy - z * sy;
    let z1 = x * sy + z * cy;
    let y1 = y;

    const cx = Math.cos(rotX), sx = Math.sin(rotX);
    let y2 = y1 * cx - z1 * sx;
    let z2 = y1 * sx + z1 * cx;
    let x2 = x1;

    const cz = Math.cos(rotZ), sz = Math.sin(rotZ);
    let x3 = x2 * cz - y2 * sz;
    let y3 = x2 * sz + y2 * cz;
    let z3 = z2;

    const fov = 720 * camZoom;
    const dist = 760;
    const scale = fov / Math.max(140, dist + z3);
    return { sx: W / 2 + x3 * scale, sy: H / 2 + y3 * scale, scale, z: z3 };
  }

  function unprojectDelta(dx, dy, scale) {
    const s = Math.max(0.25, scale || 1);
    let x3 = dx / s, y3 = dy / s, z3 = 0;

    const cz = Math.cos(-rotZ), sz = Math.sin(-rotZ);
    let x2 = x3 * cz - y3 * sz;
    let y2 = x3 * sz + y3 * cz;
    let z2 = z3;

    const cx = Math.cos(-rotX), sx = Math.sin(-rotX);
    let y1 = y2 * cx - z2 * sx;
    let z1 = y2 * sx + z2 * cx;
    let x1 = x2;

    const cy = Math.cos(-rotY), sy = Math.sin(-rotY);
    return {
      dx: x1 * cy - z1 * sy,
      dy: y1,
      dz: x1 * sy + z1 * cy,
    };
  }

  function stepGravityAndPhysics() {
    const now = Date.now();
    const gravityActive = !isDragging && (lastDragEndTs === 0 || (now - lastDragEndTs) >= RECLUSTER_DELAY_MS);

    // Hold-to-pin charge check while dragging a nucleus steady
    if (isDragging && dragMode === "nucleus" && dragTarget && holdStillStartTs > 0 && !justPinnedThisDrag) {
      const elapsed = now - holdStillStartTs;
      pinProgress = Math.min(1, elapsed / PIN_HOLD_MS);
      if (pinProgress >= 1) {
        dragTarget.phys.pinned = true;
        justPinnedThisDrag = true;
      }
    } else if (!isDragging) {
      pinProgress = 0;
    }

    const targetAlpha = (viewLevel === "L0" && spaceMode === "world") ? 1.0 : 0.0;
    worldAlpha += (targetAlpha - worldAlpha) * 0.05;

    // 1. Calm 3D rotation (pauses on hover so targets never run away)
    if (!isDragging && !hoverItem && (viewLevel === "L1" || spaceMode === "void")) {
      rotY += viewLevel === "L1" ? 0.0008 : 0.0016;
      rotX += Math.sin(pulsePhase * 0.25) * 0.0002;
      rotZ += 0.0002;
    }

    // L0 Global: World Globe Morph vs Quantum Realm Constant-Speed Slingshot
    if (viewLevel === "L0" && spaceMode === "world") {
      if (isDragging) lastWorldInteractTs = now;
      const wantGlobe = isDragging || !!selectedSite || (lastWorldInteractTs > 0 && (now - lastWorldInteractTs) < GLOBE_UNFOLD_MS);
      globeMorph += ((wantGlobe ? 1.0 : 0.0) - globeMorph) * 0.06;

      if (selectedSite && !isDragging && targetRotX !== null && targetRotY !== null) {
        rotX += (targetRotX - rotX) * 0.08;
        rotY += (targetRotY - rotY) * 0.08;
        rotZ += (0.0 - rotZ) * 0.08;
      } else if (!wantGlobe && globeMorph < 0.25) {
        rotX += (1.05 - rotX) * 0.04;
        rotY += (0.0 - rotY) * 0.04;
        rotZ += (0.0 - rotZ) * 0.04;
      }

      const t = Math.min(1, (now - worldGlideStartTs) / WORLD_GLIDE_MS);
      const e = easeInOutCubic(t);
      const coreT = getMorphedPoint(podCore.worldPos.lat, podCore.worldPos.lon, podCore.worldPos.centralLon, -14, GLOBE_RADIUS + 14);
      if (!(isDragging && dragMode === "pod_core")) {
        podCore.x3 = podCore.glideFrom.x + (coreT.x - podCore.glideFrom.x) * e;
        podCore.y3 = podCore.glideFrom.y + (coreT.y - podCore.glideFrom.y) * e;
        podCore.z3 = podCore.glideFrom.z + (coreT.z - podCore.glideFrom.z) * e;
      }
      peerBlackHoles.forEach((b) => {
        const bt = getMorphedPoint(b.worldPos.lat, b.worldPos.lon, b.worldPos.centralLon, -14, GLOBE_RADIUS + 14);
        b.x3 = b.glideFrom.x + (bt.x - b.glideFrom.x) * e;
        b.y3 = b.glideFrom.y + (bt.y - b.glideFrom.y) * e;
        b.z3 = b.glideFrom.z + (bt.z - b.glideFrom.z) * e;
      });
    } else if (viewLevel === "L0") {
      const allBH = [podCore, ...peerBlackHoles];
      peerBlackHoles.forEach((b) => {
        const distOrigin = Math.hypot(b.x3, b.y3, b.z3);
        if (distOrigin > 680) {
          b.vx -= (b.x3 / distOrigin) * 0.012;
          b.vy -= (b.y3 / distOrigin) * 0.012;
          b.vz -= (b.z3 / distOrigin) * 0.012;
        }
        for (const other of allBH) {
          if (other === b) continue;
          const dx = b.x3 - other.x3;
          const dy = b.y3 - other.y3;
          const dz = b.z3 - other.z3;
          const dist = Math.max(1, Math.hypot(dx, dy, dz));
          if (dist < BH_HALO_DIST) {
            const push = (1 - dist / BH_HALO_DIST) * 0.025;
            b.vx += (dx / dist) * push + (-dz / dist) * (push * 0.65);
            b.vy += (dy / dist) * push;
            b.vz += (dz / dist) * push + (dx / dist) * (push * 0.65);
          }
        }
        const spd = Math.hypot(b.vx, b.vy, b.vz);
        if (spd > MAX_BH_SPEED) {
          const s = MAX_BH_SPEED / spd;
          b.vx *= s; b.vy *= s; b.vz *= s;
        } else if (spd < 0.15 && spd > 0.001) {
          const s = 0.18 / spd;
          b.vx *= s; b.vy *= s; b.vz *= s;
        }
        b.x3 += b.vx; b.y3 += b.vy; b.z3 += b.vz;
      });
    }

    // 2. POD CORE smooth return to (0, 0, 0) after 30s idle (only in L1 or Quantum Realm)
    const coreReturning = !(viewLevel === "L0" && spaceMode === "world") && !(isDragging && dragMode === "pod_core") &&
      (podCore.lastDragEndTs === 0 || (now - podCore.lastDragEndTs) >= CORE_RETURN_DELAY_MS);
    if (coreReturning && (Math.abs(podCore.x3) > 0.2 || Math.abs(podCore.y3) > 0.2 || Math.abs(podCore.z3) > 0.2)) {
      podCore.vx = (podCore.vx - podCore.x3 * 0.008) * 0.88;
      podCore.vy = (podCore.vy - podCore.y3 * 0.008) * 0.88;
      podCore.vz = (podCore.vz - podCore.z3 * 0.008) * 0.88;
      podCore.x3 += podCore.vx;
      podCore.y3 += podCore.vy;
      podCore.z3 += podCore.vz;
    }

    // 3. Staggered orbital tether to POD CORE + pure short-range repulsion (no clumping)
    if (!focusedSubnet && topoNuclei.length > 0 && gravityActive) {
      const nCount = topoNuclei.length;
      const minSep = nCount >= 10 ? 185 : 165;
      const radialK = 0.0065;
      const repelK = 0.018;
      const damping = 0.86;

      for (let i = 0; i < nCount; i++) {
        const a = topoNuclei[i];
        if (a.phys.pinned) {
          a.x3 = a.phys.x;
          a.y3 = a.phys.y;
          a.z3 = a.phys.z;
          continue;
        }

        let fx = 0, fy = 0, fz = 0;
        const rx = a.phys.x - podCore.x3;
        const ry = a.phys.y - podCore.y3;
        const rz = a.phys.z - podCore.z3;
        const rDist = Math.max(1, Math.hypot(rx, ry, rz));
        const targetR = a.phys.targetR || 195;
        const rErr = targetR - rDist;
        fx += (rx / rDist) * rErr * radialK;
        fy += (ry / rDist) * rErr * radialK;
        fz += (rz / rDist) * rErr * radialK;

        for (let j = 0; j < nCount; j++) {
          if (i === j) continue;
          const b = topoNuclei[j];
          const dx = a.phys.x - b.phys.x;
          const dy = a.phys.y - b.phys.y;
          const dz = a.phys.z - b.phys.z;
          const dist = Math.max(1, Math.hypot(dx, dy, dz));
          if (dist < minSep) {
            const push = (minSep - dist) * repelK;
            fx += (dx / dist) * push;
            fy += (dy / dist) * push;
            fz += (dz / dist) * push;
          }
        }

        a.phys.vx = (a.phys.vx + fx) * damping;
        a.phys.vy = (a.phys.vy + fy) * damping;
        a.phys.vz = (a.phys.vz + fz) * damping;
        a.phys.x += a.phys.vx;
        a.phys.y += a.phys.vy;
        a.phys.z += a.phys.vz;

        a.x3 = a.phys.x;
        a.y3 = a.phys.y;
        a.z3 = a.phys.z;
      }
    }

    // 4. Orbiting rack electrons + elastic snap-back spring
    const stiffness = 0.14;
    const eDamping = 0.76;
    topoNodes.forEach((nd) => {
      const beingDragged = isDragging && dragMode === "electron" && dragTarget === nd;
      if (!beingDragged) {
        nd.orbitAngle += nd.parent.orbitSpeed;
        nd.relX = Math.cos(nd.orbitAngle) * nd.parent.orbitR;
        nd.relY = Math.sin(nd.orbitAngle) * nd.parent.orbitR * Math.cos(nd.parent.tiltX);
        nd.relZ = Math.sin(nd.orbitAngle) * nd.parent.orbitR * Math.sin(nd.parent.tiltX);

        if (Math.abs(nd.ox) > 0.05 || Math.abs(nd.oy) > 0.05 || Math.abs(nd.oz) > 0.05 ||
            Math.abs(nd.vx) > 0.05 || Math.abs(nd.vy) > 0.05 || Math.abs(nd.vz) > 0.05) {
          nd.vx = (nd.vx - nd.ox * stiffness) * eDamping;
          nd.vy = (nd.vy - nd.oy * stiffness) * eDamping;
          nd.vz = (nd.vz - nd.oz * stiffness) * eDamping;
          nd.ox += nd.vx;
          nd.oy += nd.vy;
          nd.oz += nd.vz;
        } else {
          nd.ox = nd.oy = nd.oz = nd.vx = nd.vy = nd.vz = 0;
        }
      }
      nd.x3 = nd.parent.x3 + nd.relX + nd.ox;
      nd.y3 = nd.parent.y3 + nd.relY + nd.oy;
      nd.z3 = nd.parent.z3 + nd.relZ + nd.oz;
    });
  }

  function drawBlackHole(ctx, sx, sy, r, anyFault, isHover, phase) {
    const outerR = r * 2.15;

    // 1. Outer gravitational lensing shimmer (bent starlight aura)
    const aura = ctx.createRadialGradient(sx, sy, r * 0.75, sx, sy, outerR);
    if (anyFault) {
      aura.addColorStop(0, "rgba(0, 0, 0, 1)");
      aura.addColorStop(0.45, "rgba(255, 42, 85, 0.55)");
      aura.addColorStop(0.7, "rgba(255, 183, 3, 0.22)");
      aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    } else {
      aura.addColorStop(0, "rgba(0, 0, 0, 1)");
      aura.addColorStop(0.44, isHover ? "rgba(255, 183, 3, 0.65)" : "rgba(0, 229, 255, 0.55)");
      aura.addColorStop(0.68, "rgba(139, 92, 246, 0.28)");
      aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    }
    ctx.beginPath();
    ctx.arc(sx, sy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = aura;
    ctx.fill();

    // 2. Shimmering bent-light photon arcs (Windows black-hole screensaver lensing effect)
    ctx.save();
    ctx.translate(sx, sy);
    for (let k = 0; k < 4; k++) {
      const a0 = phase * (k % 2 === 0 ? 1.4 : -1.1) + k * (Math.PI / 2);
      const wobble = Math.sin(phase * 2.3 + k * 1.7) * 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.16 + k * 0.14) + wobble, a0, a0 + Math.PI * 0.62);
      ctx.strokeStyle = anyFault
        ? (k % 2 === 0 ? "rgba(255, 143, 163, 0.8)" : "rgba(255, 183, 3, 0.55)")
        : (k % 2 === 0 ? "rgba(210, 250, 255, 0.85)" : "rgba(167, 139, 250, 0.6)");
      ctx.lineWidth = k === 0 ? 2.2 : 1.3;
      ctx.stroke();
    }
    ctx.restore();

    // 3. Pitch-black event horizon
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.92, 0, Math.PI * 2);
    ctx.fillStyle = "#010306";
    ctx.fill();

    // 4. Razor-sharp inner photon ring
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.96, 0, Math.PI * 2);
    ctx.lineWidth = isHover ? 2.4 : 1.6;
    ctx.strokeStyle = isHover ? "#ffb703" : (anyFault ? "#ff8fa3" : "#b8f4ff");
    ctx.stroke();

    // Label
    ctx.fillStyle = anyFault ? "#ff8fa3" : "rgba(184, 244, 255, 0.9)";
    ctx.font = `bold ${Math.max(8, Math.round(9 * (r / 20)))}px monospace`;
    ctx.textAlign = "center";
    ctx.fillText("POD CORE", sx, sy + outerR + 6);
  }

  function draw3DSphere(ctx, sx, sy, r, color, isHover, isFault, pulse) {
    if (isFault || isHover) {
      ctx.beginPath();
      ctx.arc(sx, sy, r + (isFault ? 9 + pulse * 1.8 : 6), 0, Math.PI * 2);
      ctx.fillStyle = isFault ? "rgba(255, 42, 85, 0.24)" : "rgba(255, 183, 3, 0.22)";
      ctx.fill();
    }

    const grad = ctx.createRadialGradient(sx - r * 0.32, sy - r * 0.32, r * 0.12, sx, sy, r);
    grad.addColorStop(0, isHover ? "#ffffff" : (isFault ? "#ff8fa3" : "#d8f8ff"));
    grad.addColorStop(0.35, isHover ? "#ffb703" : color);
    grad.addColorStop(1, "#05121d");

    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = isHover || isFault ? 2.2 : 1.3;
    ctx.strokeStyle = isHover ? "#ffffff" : color;
    ctx.stroke();
  }

  function drawMoleculeCanvas() {
    const canvas = document.getElementById("fleet-molecule-canvas");
    if (!canvas || viewMode !== "molecule") return;
    const ctx = canvas.getContext("2d");
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(600, rect.width || 600);
    const H = Math.max(420, rect.height || 420);

    if (canvas.width !== Math.floor(W * dpr) || canvas.height !== Math.floor(H * dpr)) {
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    pulsePhase = (pulsePhase + 0.045) % (Math.PI * 200);
    const pulse = Math.sin(pulsePhase) * 3;

    stepGravityAndPhysics();

    ctx.fillStyle = "#040b12";
    ctx.fillRect(0, 0, W, H);

    const waitMs = lastDragEndTs ? Math.max(0, RECLUSTER_DELAY_MS - (Date.now() - lastDragEndTs)) : 0;
    const gravTxt = waitMs > 0 && !isDragging
      ? ` • GRAVITY IN ${Math.ceil(waitMs / 1000)}s`
      : " • ZERO-G GRAVITY";
    const liveSubCount = new Set(cachedRacks.map((r) => r.subnet)).size;
    const capTxt = ` • SUBNETS: ${liveSubCount}/${MAX_POD_SUBNETS} POD LIMIT`;

    ctx.fillStyle = "rgba(126, 200, 227, 0.68)";
    ctx.font = "10px monospace";
    ctx.textAlign = "left";
    ctx.fillText(`3D L0 • DRAG POD CORE/NUCLEUS • HOLD 2.5s TO PIN • WHEEL: ZOOM${gravTxt}${capTxt}`, 16, 22);

    if (worldAlpha > 0.01) {
      ctx.save();
      if (globeMorph > 0.05) {
        const centerP = project3D(0, 0, 0, W, H);
        const edgeP = project3D(GLOBE_RADIUS, 0, 0, W, H);
        const screenR = Math.hypot(edgeP.sx - centerP.sx, edgeP.sy - centerP.sy);
        ctx.beginPath();
        ctx.arc(centerP.sx, centerP.sy, Math.max(20, screenR), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(6, 20, 34, ${(0.36 * globeMorph * worldAlpha).toFixed(3)})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(0, 229, 255, ${(0.18 * globeMorph * worldAlpha).toFixed(3)})`;
        ctx.lineWidth = 1.0;
        ctx.stroke();
      }
      CONTINENT_LATLON.forEach((c) => {
        ctx.beginPath();
        c.coords.forEach(([lat, lon], idx) => {
          const mp = getMorphedPoint(lat, lon, c.centralLon, 18, GLOBE_RADIUS);
          const p = project3D(mp.x, mp.y, mp.z, W, H);
          if (idx === 0) ctx.moveTo(p.sx, p.sy);
          else ctx.lineTo(p.sx, p.sy);
        });
        ctx.closePath();
        ctx.fillStyle = `rgba(12, 34, 52, ${(0.42 * worldAlpha).toFixed(3)})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(0, 229, 255, ${(0.34 * worldAlpha).toFixed(3)})`;
        ctx.lineWidth = 0.95;
        ctx.stroke();
      });
      ctx.restore();
    }

    podCore._p = project3D(podCore.x3, podCore.y3, podCore.z3, W, H);
    peerBlackHoles.forEach((b) => { b._p = project3D(b.x3, b.y3, b.z3, W, H); });

    if (viewLevel === "L0") {
      const anyGlobalFault = topoNuclei.some((n) => n.hasFault);
      ctx.save();
      ENTANGLEMENT_PAIRS.forEach(([idA, idB], idx) => {
        const a = getSiteById(idA);
        const b = getSiteById(idB);
        if (!a || !b || !a._p || !b._p) return;
        const isAlert = anyGlobalFault && (idA === "podCore" || idB === "podCore");
        const mx = (a._p.sx + b._p.sx) * 0.5;
        const my = (a._p.sy + b._p.sy) * 0.5 - 28 - Math.sin(pulsePhase * 0.8 + idx) * 8;
        ctx.beginPath();
        ctx.moveTo(a._p.sx, a._p.sy);
        ctx.quadraticCurveTo(mx, my, b._p.sx, b._p.sy);
        ctx.strokeStyle = isAlert ? "rgba(255, 42, 85, 0.72)" : "rgba(167, 139, 250, 0.42)";
        ctx.lineWidth = isAlert ? 2.2 : 1.4;
        ctx.setLineDash([4, 6]);
        ctx.lineDashOffset = -(pulsePhase * 12);
        ctx.stroke();

        const tPulse = ((pulsePhase * 0.18 + idx * 0.27) % 1);
        const inv = 1 - tPulse;
        const px = inv * inv * a._p.sx + 2 * inv * tPulse * mx + tPulse * tPulse * b._p.sx;
        const py = inv * inv * a._p.sy + 2 * inv * tPulse * my + tPulse * tPulse * b._p.sy;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(px, py, isAlert ? 3.5 : 2.6, 0, Math.PI * 2);
        ctx.fillStyle = isAlert ? "#ff2a55" : "#00e5ff";
        ctx.fill();
      });
      ctx.restore();

      const drawSitePin = (site, isPrimary, phaseOffset) => {
        const isSel = selectedSite === site;
        const pinR = isSel ? 13 : (isPrimary ? 8 : 7);
        const isFault = isPrimary && anyGlobalFault;
        if (isSel) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(site._p.sx, site._p.sy, pinR + 9 + Math.sin(pulsePhase * 2) * 2, 0, Math.PI * 2);
          ctx.strokeStyle = "#ffb703";
          ctx.lineWidth = 2.0;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
          ctx.restore();
        }
        drawBlackHole(ctx, site._p.sx, site._p.sy, pinR, isFault, isSel, pulsePhase + phaseOffset);
        ctx.fillStyle = isSel ? "#ffb703" : (isFault ? "#ff2a55" : (isPrimary ? "#00e5ff" : "rgba(203, 232, 246, 0.90)"));
        ctx.font = isSel ? "bold 13px monospace" : (isPrimary ? "bold 10px monospace" : "bold 9px monospace");
        ctx.textAlign = "center";
        ctx.fillText(site.siteName, site._p.sx, site._p.sy + pinR + (isSel ? 17 : 13));
        if (isSel) {
          ctx.fillStyle = "#00e5ff";
          ctx.font = "bold 10px monospace";
          ctx.fillText("[CLICK AGAIN TO ENTER L1]", site._p.sx, site._p.sy + pinR + 30);
        } else if (isPrimary) {
          ctx.fillStyle = "rgba(126, 200, 227, 0.78)";
          ctx.font = "9px monospace";
          ctx.fillText(`${liveSubCount} SUBNETS • ${cachedRacks.length} RACKS`, site._p.sx, site._p.sy + pinR + 24);
        }
      };

      peerBlackHoles.forEach((b, bIdx) => drawSitePin(b, false, bIdx + 1));
      drawSitePin(podCore, true, 0);
      return;
    }
    topoNuclei.forEach((n) => { n._p = project3D(n.x3, n.y3, n.z3, W, H); });
    topoNodes.forEach((n) => { n._p = project3D(n.x3, n.y3, n.z3, W, H); });

    // Gravitational tethers from POD CORE to each Subnet Nucleus
    if (!focusedSubnet && topoNuclei.length > 0) {
      ctx.save();
      ctx.setLineDash([5, 5]);
      topoNuclei.forEach((nuc) => {
        ctx.beginPath();
        ctx.moveTo(podCore._p.sx, podCore._p.sy);
        ctx.lineTo(nuc._p.sx, nuc._p.sy);
        ctx.strokeStyle = nuc.hasFault
          ? "rgba(255, 42, 85, 0.55)"
          : (nuc.phys.pinned ? "rgba(255, 183, 3, 0.45)" : "rgba(0, 229, 255, 0.30)");
        ctx.lineWidth = nuc.hasFault ? 2.0 : 1.3;
        ctx.stroke();
      });
      ctx.restore();
    }

    // 3D tilted orbital rings
    topoNuclei.forEach((nuc) => {
      ctx.beginPath();
      const steps = 48;
      for (let s = 0; s <= steps; s++) {
        const a = (s / steps) * Math.PI * 2;
        const px = nuc.x3 + Math.cos(a) * nuc.orbitR;
        const py = nuc.y3 + Math.sin(a) * nuc.orbitR * Math.cos(nuc.tiltX);
        const pz = nuc.z3 + Math.sin(a) * nuc.orbitR * Math.sin(nuc.tiltX);
        const p = project3D(px, py, pz, W, H);
        if (s === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.strokeStyle = nuc.hasFault ? "rgba(255, 42, 85, 0.35)" : `${nuc.color}2e`;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    });

    // Bonds from nucleus to rack electrons
    topoNodes.forEach((nd) => {
      const stretched = Math.hypot(nd.ox, nd.oy, nd.oz) > 4;
      ctx.beginPath();
      ctx.moveTo(nd.parent._p.sx, nd.parent._p.sy);
      ctx.lineTo(nd._p.sx, nd._p.sy);
      ctx.strokeStyle = stretched ? "#ffb703" : (hoverItem === nd ? "#ffb703" : (nd.rack.hasFault ? "rgba(255,42,85,0.75)" : `${nd.color}66`));
      ctx.lineWidth = stretched || hoverItem === nd || nd.rack.hasFault ? 2.4 : 1.4;
      ctx.stroke();
    });

    const anyPodFault = topoNuclei.some((n) => n.hasFault);
    const renderList = [
      ...(!focusedSubnet && topoNuclei.length > 0 ? [podCore] : []),
      ...topoNuclei,
      ...topoNodes,
    ].sort((a, b) => b._p.z - a._p.z);

    renderList.forEach((item) => {
      const p = item._p;
      const rScaled = Math.max(8, item.r * p.scale);
      item._sr = rScaled;
      const isHover = hoverItem === item || dragTarget === item;

      if (item.type === "pod_core") {
        drawBlackHole(ctx, p.sx, p.sy, rScaled, anyPodFault, isHover, pulsePhase);
      } else if (item.type === "nucleus") {
        draw3DSphere(ctx, p.sx, p.sy, rScaled, item.color, isHover, item.hasFault, pulse);

        // Hold-to-pin charging arc
        if (isDragging && dragMode === "nucleus" && dragTarget === item && pinProgress > 0.05 && !item.phys.pinned) {
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, rScaled + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pinProgress);
          ctx.strokeStyle = "#ffb703";
          ctx.lineWidth = 3;
          ctx.stroke();
        }

        // Pinned lock ring + badge
        if (item.phys.pinned) {
          ctx.save();
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(p.sx, p.sy, rScaled + 6, 0, Math.PI * 2);
          ctx.strokeStyle = "#ffb703";
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.restore();
        }

        ctx.fillStyle = "#ffffff";
        ctx.font = `bold ${Math.max(9, Math.round(10 * p.scale))}px monospace`;
        ctx.textAlign = "center";
        const topLbl = item.phys.pinned ? `📌 ${item.subnet}` : item.subnet;
        ctx.fillText(topLbl, p.sx, p.sy - rScaled - 8);

        ctx.fillStyle = item.hasFault ? "#ff8fa3" : (item.phys.pinned ? "#ffb703" : item.color);
        ctx.font = `bold ${Math.max(9, Math.round(9 * p.scale))}px monospace`;
        const subLbl = item.hasFault
          ? `⚠ ${item.faultCount} FAULT`
          : (item.phys.pinned ? `PINNED • ${item.count} RACK${item.count > 1 ? "S" : ""}` : `${item.count} RACK${item.count > 1 ? "S" : ""}`);
        ctx.fillText(subLbl, p.sx, p.sy + rScaled + 13);
      } else {
        draw3DSphere(ctx, p.sx, p.sy, rScaled, item.color, isHover, item.rack.hasFault, pulse);
        ctx.fillStyle = "#e6f7ff";
        ctx.font = `bold ${Math.max(9, Math.round(10 * p.scale))}px monospace`;
        ctx.textAlign = "center";
        ctx.fillText(item.rack.rack_id.slice(0, 14), p.sx, p.sy - rScaled - 6);

        ctx.fillStyle = item.rack.hasFault ? "#ff8fa3" : "#7ec8e3";
        ctx.font = `${Math.max(8, Math.round(9 * p.scale))}px monospace`;
        const botLbl = item.rack.hasFault ? `⚠ FAULT • ${item.rack.host_ip}` : item.rack.host_ip;
        ctx.fillText(botLbl, p.sx, p.sy + rScaled + 12);
      }
    });
  }

  async function refreshMoleculeView() {
    const { allRacks } = await fetchTopologyData();
    build3DTopology(allRacks);
    drawMoleculeCanvas();

    const resetBtn = document.getElementById("btn-molecule-reset-subnet");
    if (resetBtn) {
      resetBtn.style.display = focusedSubnet ? "inline-flex" : "none";
      resetBtn.textContent = `✕ ALL SUBNETS (FOCUSED: ${focusedSubnet})`;
    }
  }

  async function populateNetDrawer() {
    const body = document.getElementById("bmas-l0-net-drawer-body");
    if (!body) return;
    body.innerHTML = `<div style="color:#7ec8e3;font-family:monospace;font-size:11px;">Scanning interfaces, subnets &amp; live rack faults...</div>`;

    const { allRacks, interfaces } = await fetchTopologyData();
    const bySubnet = new Map();
    allRacks.forEach((rk) => {
      if (!bySubnet.has(rk.subnet)) bySubnet.set(rk.subnet, []);
      bySubnet.get(rk.subnet).push(rk);
    });

    const pct = Math.min(100, Math.round((bySubnet.size / MAX_POD_SUBNETS) * 100));
    const capColor = bySubnet.size >= MAX_POD_SUBNETS ? FAULT_RED : (bySubnet.size >= 12 ? "#ffb703" : "#00e676");
    let html = `
      <div style="background:#071522;border:1px solid ${capColor};border-radius:6px;padding:8px 10px;margin-bottom:12px;font-family:monospace;font-size:11px;">
        <div style="display:flex;justify-content:space-between;color:${capColor};font-weight:bold;">
          <span>POD SUBNET CAPACITY</span>
          <span>${bySubnet.size} / ${MAX_POD_SUBNETS} LIMIT</span>
        </div>
        <div style="height:5px;background:#0d2538;border-radius:3px;margin-top:6px;overflow:hidden;">
          <div style="width:${pct}%;height:100%;background:${capColor};"></div>
        </div>
        ${bySubnet.size >= MAX_POD_SUBNETS ? `<div style="color:${FAULT_RED};margin-top:5px;font-size:10px;">POD LIMIT REACHED — Deploy additional BMAS Command Plane instance to expand.</div>` : `<div style="color:#7ec8e3;margin-top:4px;font-size:10px;">Enterprise Pod SKU: up to 150 Racks / 15 Subnets</div>`}
      </div>
      <div style="margin-bottom:10px;font-family:monospace;font-size:11px;color:#00e5ff;font-weight:bold;">SUBNET &amp; VLAN MOLECULES (${bySubnet.size})</div>`;

    bySubnet.forEach((rks, subnet) => {
      const hasSubFault = rks.some((r) => r.hasFault);
      const isPinned = nucleusPhys.get(subnet)?.pinned;
      html += `
        <div style="background:#081622;border:1px solid ${hasSubFault ? FAULT_RED : (isPinned ? "#ffb703" : "#163648")};border-radius:6px;padding:8px 10px;margin-bottom:8px;font-family:monospace;font-size:11px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <span style="color:${hasSubFault ? FAULT_RED : "#00e676"};font-weight:bold;">${hasSubFault ? "⚠ " : ""}${isPinned ? "📌 " : ""}${subnet}</span>
            <button class="hud-btn bmas-focus-subnet-btn" data-subnet="${subnet}" style="padding:2px 7px;font-size:10px;border-color:#00e5ff;color:#00e5ff;">⚛ FOCUS</button>
          </div>
          ${rks.map((r) => `<div style="color:#cbd5e1;padding:2px 0;">• <b>${r.rack_id}</b> <span style="color:#7ec8e3;">(${r.host_ip})</span> <span style="color:#ffb703;">VLAN: ${r.oob_vlan}</span>${r.hasFault ? ` <span style="color:${FAULT_RED};font-weight:bold;">[⚠ FAULT]</span>` : ""}</div>`).join("")}
        </div>`;
    });

    html += `<div style="margin:14px 0 8px;font-family:monospace;font-size:11px;color:#00e5ff;font-weight:bold;">GATEWAY HOST INTERFACES (${interfaces.length})</div>`;
    if (interfaces.length === 0) {
      html += `<div style="color:#64748b;font-family:monospace;font-size:11px;">No host interfaces returned from /api/v1/discovery/interfaces.</div>`;
    } else {
      interfaces.forEach((ifc) => {
        const name = ifc.name || ifc.iface || ifc.interface || "nic";
        const ip = ifc.ip || ifc.ipv4 || ifc.cidr || (Array.isArray(ifc.addresses) ? ifc.addresses.join(", ") : "—");
        const state = ifc.state || ifc.status || "UP";
        html += `
          <div style="background:#06111b;border:1px solid #122b3a;border-radius:5px;padding:6px 8px;margin-bottom:6px;font-family:monospace;font-size:11px;">
            <span style="color:#38bdf8;font-weight:bold;">${name}</span>
            <span style="color:#6ee7b7;margin-left:6px;">[${state}]</span>
            <div style="color:#94a3b8;margin-top:2px;">${ip}</div>
          </div>`;
      });
    }

    body.innerHTML = html;
    body.querySelectorAll(".bmas-focus-subnet-btn").forEach((btn) => {
      btn.onclick = () => {
        focusedSubnet = btn.dataset.subnet;
        setViewMode("molecule");
      };
    });
  }

  function setViewMode(mode) {
    viewMode = mode;
    const goCanvas = document.getElementById("fleet-go-canvas");
    const molCanvas = document.getElementById("fleet-molecule-canvas");
    const btnGrid = document.getElementById("btn-l0-mode-grid");
    const btnMol = document.getElementById("btn-l0-mode-molecule");
    const btnReset3d = document.getElementById("btn-l0-reset-3d");

    if (goCanvas) goCanvas.style.display = mode === "grid" ? "block" : "none";
    if (molCanvas) molCanvas.style.display = mode === "molecule" ? "block" : "none";
    if (btnReset3d) btnReset3d.style.display = mode === "molecule" ? "inline-flex" : "none";
    const btnVoid = document.getElementById("btn-space-void");
    const btnWorld = document.getElementById("btn-space-world");
    if (btnVoid) btnVoid.style.display = mode === "molecule" ? "inline-flex" : "none";
    if (btnWorld) btnWorld.style.display = mode === "molecule" ? "inline-flex" : "none";
    updateBreadcrumbs();

    if (btnGrid) {
      btnGrid.style.borderColor = mode === "grid" ? "#00e5ff" : "";
      btnGrid.style.color = mode === "grid" ? "#00e5ff" : "";
    }
    if (btnMol) {
      btnMol.style.borderColor = mode === "molecule" ? "#00e676" : "";
      btnMol.style.color = mode === "molecule" ? "#00e676" : "";
    }

    if (mode === "molecule") {
      refreshMoleculeView();
      if (!pollTimer) {
        pollTimer = setInterval(() => {
          const ov = document.getElementById("bmas-fleet-overlay");
          if (viewMode === "molecule" && ov && ov.style.display !== "none" && !isDragging) {
            refreshMoleculeView();
          }
        }, 4000);
      }
      if (!animFrame) {
        const tick = () => {
          if (viewMode === "molecule") {
            drawMoleculeCanvas();
            animFrame = requestAnimationFrame(tick);
          } else {
            animFrame = null;
          }
        };
        animFrame = requestAnimationFrame(tick);
      }
    }
  }

  function hitTest(mx, my) {
    const hitList = [
      ...topoNodes,
      ...topoNuclei,
      ...(!focusedSubnet && topoNuclei.length > 0 ? [podCore] : []),
    ].sort((a, b) => (a._p?.z || 0) - (b._p?.z || 0));
    for (const item of hitList) {
      const hitR = item.type === "pod_core" ? (item._sr || item.r) * 1.35 : (item._sr || item.r) + 5;
      if (item._p && Math.hypot(mx - item._p.sx, my - item._p.sy) <= hitR) {
        return item;
      }
    }
    return null;
  }

  function mountL0Enhancements() {
    const ov = document.getElementById("bmas-fleet-overlay");
    const goCanvas = document.getElementById("fleet-go-canvas");
    if (!ov || !goCanvas || document.getElementById("fleet-molecule-canvas")) return;

    const molCanvas = document.createElement("canvas");
    molCanvas.id = "fleet-molecule-canvas";
    molCanvas.style.cssText = "width:100%;height:100%;display:none;cursor:grab;";
    goCanvas.parentNode.insertBefore(molCanvas, goCanvas.nextSibling);

    const firstScaleBtn = ov.querySelector(".fleet-scale-btn");
    if (firstScaleBtn && firstScaleBtn.parentNode) {
      const wrap = document.createElement("span");
      wrap.style.cssText = "display:inline-flex;gap:6px;margin-right:12px;align-items:center;";
      wrap.innerHTML = `
        <button id="btn-l0-mode-grid" class="hud-btn" style="padding:4px 10px;border-color:#00e5ff;color:#00e5ff;">GRID</button>
        <button id="btn-l0-mode-molecule" class="hud-btn" style="padding:4px 10px;">⚛ 3D MOLECULE</button>
        <button id="btn-space-void" class="hud-btn" style="display:none;padding:4px 8px;font-size:11px;border-color:#00e5ff;color:#00e5ff;">QUANTUM REALM</button>
        <button id="btn-space-world" class="hud-btn" style="display:none;padding:4px 8px;font-size:11px;">WORLD</button>
        <button id="btn-l0-reset-3d" class="hud-btn" style="display:none;padding:4px 8px;font-size:11px;border-color:#7ec8e3;color:#7ec8e3;">⟲ RESET 3D</button>
        <button id="btn-molecule-reset-subnet" class="hud-btn" style="display:none;padding:4px 10px;border-color:#ffb703;color:#ffb703;font-size:11px;"></button>
      `;
      firstScaleBtn.parentNode.insertBefore(wrap, firstScaleBtn);
      document.getElementById("btn-l0-mode-grid").onclick = () => setViewMode("grid");
      document.getElementById("btn-l0-mode-molecule").onclick = () => {
        focusedSubnet = null;
        setViewMode("molecule");
      };
      document.getElementById("btn-space-void").onclick = () => setSpaceMode("void");
      document.getElementById("btn-space-world").onclick = () => setSpaceMode("world");
      document.getElementById("btn-l0-reset-3d").onclick = () => {
        rotX = 0.32; rotY = -0.28; rotZ = 0.0; camZoom = 1.0;
        focusedSubnet = null;
        lastDragEndTs = 0;
        podCore.x3 = podCore.y3 = podCore.z3 = 0;
        podCore.vx = podCore.vy = podCore.vz = 0;
        podCore.lastDragEndTs = 0;
        nucleusPhys.clear();
        refreshMoleculeView();
      };
      document.getElementById("btn-molecule-reset-subnet").onclick = () => {
        focusedSubnet = null;
        refreshMoleculeView();
      };
    }

    const fab = document.createElement("button");
    fab.id = "btn-l0-net-vlan-fab";
    fab.className = "hud-btn";
    fab.textContent = "🌐 NETWORK & VLAN";
    fab.style.cssText = [
      "position:fixed", "bottom:18px", "left:20px", "z-index:1150",
      "padding:8px 14px", "border-radius:999px", "font-family:monospace", "font-size:11px",
      "font-weight:700", "background:rgba(7,23,36,0.94)", "border:1px solid #00e5ff",
      "color:#00e5ff", "box-shadow:0 0 16px rgba(0,229,255,0.22)", "cursor:pointer"
    ].join(";");
    ov.appendChild(fab);

    const canvasWrap = goCanvas.parentNode;
    if (canvasWrap) {
      canvasWrap.style.transition = "padding-right 0.2s ease";
      canvasWrap.style.boxSizing = "border-box";
    }
    if (canvasWrap) {
      canvasWrap.style.position = "relative";
      const crumb = document.createElement("div");
      crumb.id = "l0-breadcrumb";
      crumb.style.cssText = "display:none;position:absolute;top:38px;left:16px;z-index:25;gap:8px;align-items:center;";
      crumb.innerHTML = `<button id="btn-crumb-global" class="hud-btn" style="font-size:12px;padding:6px 12px;border-color:#ffb703;color:#ffb703;background:rgba(7,23,36,0.92);box-shadow:0 0 12px rgba(255,183,3,0.35);">◂ BACK TO GLOBAL (L0)</button>`;
      canvasWrap.appendChild(crumb);
      document.getElementById("btn-crumb-global").onclick = () => exitToGlobalL0();
    }

    const drawer = document.createElement("div");
    drawer.id = "bmas-l0-net-drawer";
    drawer.style.cssText = [
      "position:fixed", "top:108px", "right:0", "bottom:0", "width:340px", "max-width:92vw",
      "z-index:1160", "background:rgba(5,13,20,0.97)", "border-left:1px solid #00e5ff",
      "border-top:1px solid #133042", "box-shadow:-8px 0 28px rgba(0,0,0,0.65)",
      "display:none", "flex-direction:column"
    ].join(";");
    drawer.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-bottom:1px solid #133042;">
        <span style="font-family:monospace;font-size:12px;font-weight:700;color:#00e5ff;">🌐 L0 NETWORK &amp; VLAN SCOPE</span>
        <button id="btn-close-l0-net-drawer" class="hud-btn" style="padding:3px 8px;border-color:#ff4d6d;color:#ff4d6d;">✕</button>
      </div>
      <div id="bmas-l0-net-drawer-body" style="padding:12px 14px;overflow-y:auto;flex:1;"></div>
    `;
    ov.appendChild(drawer);

    const setDrawerOpen = (open) => {
      if (open && canvasWrap) {
        const topPx = Math.max(96, Math.round(canvasWrap.getBoundingClientRect().top));
        drawer.style.top = `${topPx}px`;
      }
      drawer.style.display = open ? "flex" : "none";
      if (canvasWrap) {
        const w = open ? Math.min(340, Math.floor(window.innerWidth * 0.92)) : 0;
        canvasWrap.style.paddingRight = w ? `${w}px` : "0px";
      }
      if (open) populateNetDrawer();
      setTimeout(() => {
        window.dispatchEvent(new Event("resize"));
        if (viewMode === "molecule") drawMoleculeCanvas();
      }, 210);
    };

    fab.onclick = () => setDrawerOpen(drawer.style.display !== "flex");
    document.getElementById("btn-close-l0-net-drawer").onclick = () => setDrawerOpen(false);

    molCanvas.addEventListener("contextmenu", (e) => e.preventDefault());
    molCanvas.addEventListener("mousedown", (e) => {
      const rect = molCanvas.getBoundingClientRect();
      const hit = hitTest(e.clientX - rect.left, e.clientY - rect.top);
      isDragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      dragDistance = 0;
      pinProgress = 0;
      justPinnedThisDrag = false;
      holdStillStartTs = 0;

      if (e.shiftKey || e.button === 2) {
        dragMode = "roll";
        dragTarget = null;
      } else if (hit && hit.type === "pod_core") {
        dragMode = "pod_core";
        dragTarget = hit;
      } else if (hit && hit.type === "nucleus") {
        dragMode = "nucleus";
        dragTarget = hit;
        holdStillStartTs = Date.now();
      } else if (hit && hit.type === "rack") {
        dragMode = "electron";
        dragTarget = hit;
      } else {
        dragMode = "orbit";
        dragTarget = null;
      }
      molCanvas.style.cursor = "grabbing";
    });

    window.addEventListener("mouseup", () => {
      if (isDragging && viewMode === "molecule" && viewLevel === "L0" && dragDistance <= 5) {
        const rect = molCanvas.getBoundingClientRect();
        const mx = lastMouseX - rect.left;
        const my = lastMouseY - rect.top;
        const allSites = [podCore, ...peerBlackHoles];
        let hitSite = null;
        for (const s of allSites) {
          if (s._p && Math.hypot(mx - s._p.sx, my - s._p.sy) <= 26) { hitSite = s; break; }
        }
        if (hitSite) {
          if (selectedSite === hitSite) {
            enterSiteL1(hitSite);
          } else {
            selectedSite = hitSite;
            lastWorldInteractTs = Date.now();
            if (hitSite.worldPos) {
              targetRotY = -(hitSite.worldPos.lon * Math.PI) / 180;
              targetRotX = Math.max(-1.2, Math.min(1.2, (hitSite.worldPos.lat * Math.PI) / 180));
            }
          }
        } else {
          selectedSite = null;
          targetRotX = null; targetRotY = null;
        }
      } else if (isDragging && viewMode === "molecule" && viewLevel === "L1" && dragMode === "pod_core" && dragDistance <= 5) {
        exitToGlobalL0();
      }
      if (isDragging && dragMode === "nucleus" && dragTarget && dragDistance > 5) {
        if (!justPinnedThisDrag) {
          // Quick drag-and-release unpins and starts 15s gravity countdown
          dragTarget.phys.pinned = false;
          lastDragEndTs = Date.now();
        }
      } else if (isDragging && dragMode === "pod_core" && dragDistance > 5) {
        podCore.lastDragEndTs = Date.now();
      }
      isDragging = false;
      dragTarget = null;
      holdStillStartTs = 0;
      pinProgress = 0;
      molCanvas.style.cursor = "grab";
    });

    molCanvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      camZoom = Math.max(0.35, Math.min(5.0, camZoom - e.deltaY * 0.0014));
    }, { passive: false });

    const tip = document.getElementById("fleet-hover-tip");
    molCanvas.addEventListener("mousemove", (e) => {
      if (isDragging) {
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        const step = Math.hypot(dx, dy);
        dragDistance += step;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;

        if (dragMode === "roll") {
          rotZ += dx * 0.008;
        } else if (dragMode === "orbit") {
          rotY += dx * 0.008;
          rotX = Math.max(-1.45, Math.min(1.45, rotX + dy * 0.008));
        } else if (dragMode === "pod_core") {
          const d3 = unprojectDelta(dx, dy, podCore._p?.scale);
          podCore.x3 += d3.dx;
          podCore.y3 += d3.dy;
          podCore.z3 += d3.dz;
          podCore.vx = podCore.vy = podCore.vz = 0;
          // Tow unpinned molecules along with POD CORE
          topoNuclei.forEach((n) => {
            if (!n.phys.pinned) {
              n.phys.x += d3.dx;
              n.phys.y += d3.dy;
              n.phys.z += d3.dz;
              n.x3 = n.phys.x;
              n.y3 = n.phys.y;
              n.z3 = n.phys.z;
            }
          });
        } else if (dragMode === "nucleus" && dragTarget) {
          if (step > 2.5) {
            holdStillStartTs = Date.now();
            pinProgress = 0;
            justPinnedThisDrag = false;
          }
          const d3 = unprojectDelta(dx, dy, dragTarget._p?.scale);
          dragTarget.phys.x += d3.dx;
          dragTarget.phys.y += d3.dy;
          dragTarget.phys.z += d3.dz;
          dragTarget.phys.vx = dragTarget.phys.vy = dragTarget.phys.vz = 0;
          dragTarget.x3 = dragTarget.phys.x;
          dragTarget.y3 = dragTarget.phys.y;
          dragTarget.z3 = dragTarget.phys.z;
        } else if (dragMode === "electron" && dragTarget) {
          const d3 = unprojectDelta(dx, dy, dragTarget._p?.scale);
          dragTarget.ox += d3.dx;
          dragTarget.oy += d3.dy;
          dragTarget.oz += d3.dz;
          dragTarget.vx = dragTarget.vy = dragTarget.vz = 0;
        }
        if (tip) tip.style.display = "none";
        return;
      }

      const rect = molCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      hoverItem = hitTest(mx, my);

      if (tip) {
        if (hoverItem && hoverItem.type === "pod_core") {
          tip.style.display = "block";
          tip.style.left = `${Math.min(rect.width - 240, mx + 14)}px`;
          tip.style.top = `${Math.min(rect.height - 80, my + 14)}px`;
          tip.innerHTML = `
            <div style="color:#b8f4ff;font-weight:bold;">POD CORE (GRAVITY WELL)</div>
            <div style="color:#7ec8e3;">DRAG TO TOW CONSTELLATION • AUTO-RETURNS IN 30s</div>`;
        } else if (hoverItem && hoverItem.type === "rack") {
          const rk = hoverItem.rack;
          tip.style.display = "block";
          tip.style.left = `${Math.min(rect.width - 240, mx + 14)}px`;
          tip.style.top = `${Math.min(rect.height - 95, my + 14)}px`;
          tip.innerHTML = `
            <div style="color:${rk.hasFault ? FAULT_RED : "#00e5ff"};font-weight:bold;">${rk.hasFault ? "⚠ " : ""}${rk.rack_id}</div>
            <div>${rk.gpu_model}</div>
            <div style="color:#00e676;">SUBNET: ${rk.subnet} • VLAN: ${rk.oob_vlan}</div>
            ${rk.hasFault ? `<div style="color:${FAULT_RED};font-weight:bold;">ACTIVE FAULT: ${rk.faultSummary}</div>` : ""}
            <div style="color:#7ec8e3;">${rk.host_ip} • CLICK: ZOOM L1 • DRAG: ELASTIC PULL</div>`;
        } else if (hoverItem && hoverItem.type === "nucleus") {
          tip.style.display = "block";
          tip.style.left = `${Math.min(rect.width - 240, mx + 14)}px`;
          tip.style.top = `${Math.min(rect.height - 80, my + 14)}px`;
          tip.innerHTML = `
            <div style="color:${hoverItem.hasFault ? FAULT_RED : "#00e676"};font-weight:bold;">${hoverItem.hasFault ? "⚠ " : ""}${hoverItem.phys.pinned ? "📌 " : ""}SUBNET NUCLEUS: ${hoverItem.subnet}</div>
            <div style="color:#7ec8e3;">${hoverItem.count} RACK(S)${hoverItem.hasFault ? ` • ${hoverItem.faultCount} FAULT(S)` : ""} • HOLD 2.5s TO PIN • CLICK TO ISOLATE</div>`;
        } else {
          tip.style.display = "none";
        }
      }
    });

    molCanvas.addEventListener("click", () => {
      if (dragDistance > 5 || !hoverItem || hoverItem.type === "pod_core") return;
      if (hoverItem.type === "rack") {
        if (window.BMASSelectPlatform) window.BMASSelectPlatform(hoverItem.rack.rack_id);
      } else if (hoverItem.type === "nucleus") {
        focusedSubnet = focusedSubnet === hoverItem.subnet ? null : hoverItem.subnet;
        refreshMoleculeView();
      }
    });

    const l0Btn = document.getElementById("btn-fleet-l0");
    if (l0Btn) l0Btn.addEventListener("click", () => { if (viewMode === "molecule") refreshMoleculeView(); });
  }

  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(mountL0Enhancements, 250);
  });
})();
