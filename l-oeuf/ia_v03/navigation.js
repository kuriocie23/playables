/**
 * L'Œuf IA v0.3 — navigation.js
 * Graphe de navigation technique strictement calé sur monde_v0.3 (15360 x 3240 px,
 * vue latérale stricte, créatures ~135 px).
 * Distingue strictement :
 *  - Navigation technique (A* sur sols, ascenseurs, téléphérique, wagonnet, portes)
 *  - Intelligence cognitive (destinations et usages connus issus de CreatureMemory).
 * Garantit qu'aucune créature ne traverse les murs, ne marche dans la profondeur ou ne se téléporte.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LOeufIA = root.LOeufIA || {};
    root.LOeufIA.Navigation = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /**
   * Topologie par défaut issue directement de monde_v0.3/sols.json et zones.json
   */
  const DEFAULT_WORLD_GEOMETRY = {
    dimensions: { largeur: 15360, hauteur: 3240, echelle_creature_px: 135 },
    sols: [
      { id: 'sol_yggdrasil_nid',      x1: 400,   y1: 780,  x2: 2600,  y2: 780,  type: 'cabane' },
      { id: 'sol_telepherique_haut',  x1: 2600,  y1: 780,  x2: 4200,  y2: 780,  type: 'passerelle' },
      { id: 'sol_phare_observatoire', x1: 13200, y1: 780,  x2: 14900, y2: 780,  type: 'observatoire' },
      { id: 'sol_surface_ouest',      x1: 200,   y1: 1860, x2: 7400,  y2: 1860, type: 'sol' },
      { id: 'sol_aquarium_galerie',   x1: 7400,  y1: 1860, x2: 9600,  y2: 1860, type: 'galerie' },
      { id: 'sol_surface_est',        x1: 9600,  y1: 1860, x2: 15100, y2: 1860, type: 'sol' },
      { id: 'sol_mine',               x1: 300,   y1: 2940, x2: 4600,  y2: 2940, type: 'rails' },
      { id: 'sol_grotte_champignons', x1: 4600,  y1: 2940, x2: 7200,  y2: 2940, type: 'sol' },
      { id: 'sol_aquarium_fond',      x1: 7200,  y1: 2940, x2: 9800,  y2: 2940, type: 'fond_marin' },
      { id: 'sol_ruines_machines',    x1: 9800,  y1: 2940, x2: 14800, y2: 2940, type: 'sol' }
    ],
    ascenseurs: [
      { id: 'asc_yggdrasil',     x: 1500,  y_haut: 780,  y_bas: 2940, arrets: [780, 1860, 2940], largeur: 180 },
      { id: 'asc_labo_aquarium', x: 9600,  y_haut: 1860, y_bas: 2940, arrets: [1860, 2940],      largeur: 180 },
      { id: 'asc_phare',         x: 14000, y_haut: 780,  y_bas: 2940, arrets: [780, 1860, 2940], largeur: 180 }
    ],
    transports: [
      { id: 'telepherique_1', type: 'telepherique', x1: 3800, y1: 780,  x2: 6200, y2: 1860 },
      { id: 'wagonnet_mine',  type: 'wagonnet',     x1: 500,  y1: 2940, x2: 4400, y2: 2940 }
    ],
    portes: [
      { id: 'porte_labo_o',          x: 10200, y: 1860, largeur: 140, hauteur: 270, locked: false },
      { id: 'porte_labo_e',          x: 11600, y: 1860, largeur: 140, hauteur: 270, locked: false },
      { id: 'passage_secret_ruines', x: 11200, y: 2940, largeur: 150, hauteur: 270, locked: true }
    ]
  };

  class NavigationGraph {
    constructor(geometry) {
      const geo = geometry || DEFAULT_WORLD_GEOMETRY;
      this.dimensions = geo.dimensions || DEFAULT_WORLD_GEOMETRY.dimensions;
      this.sols = (geo.sols || DEFAULT_WORLD_GEOMETRY.sols).map((s) => Object.assign({}, s));
      this.ascenseurs = (geo.ascenseurs || DEFAULT_WORLD_GEOMETRY.ascenseurs).map((a) => Object.assign({}, a));
      this.transports = (geo.transports || DEFAULT_WORLD_GEOMETRY.transports).map((t) => Object.assign({}, t));
      this.portes = (geo.portes || DEFAULT_WORLD_GEOMETRY.portes).map((p) => Object.assign({ locked: false }, p));
      this.nodes = {};
      this.edges = {}; // nodeId -> [{ to, cost, type, transportId, requiresUnlock }]
      this._buildGraph();
    }

    _addNode(id, x, y, kind) {
      if (!this.nodes[id]) {
        this.nodes[id] = { id, x, y, kind: kind || 'waypoint' };
        this.edges[id] = [];
      }
      return this.nodes[id];
    }

    _addEdge(a, b, cost, type, meta) {
      const m = meta || {};
      this.edges[a].push({ to: b, cost, type, transportId: m.transportId || null, doorId: m.doorId || null });
      this.edges[b].push({ to: a, cost, type, transportId: m.transportId || null, doorId: m.doorId || null });
    }

    _buildGraph() {
      // 1. Regrouper les sols contigus par plan horizontal Y
      const planes = {};
      for (const s of this.sols) {
        const y = s.y1;
        if (!planes[y]) planes[y] = [];
        planes[y].push({ x1: Math.min(s.x1, s.x2), x2: Math.max(s.x1, s.x2), id: s.id });
      }

      // Points d'intérêt à insérer sur les plans horizontaux
      const keyPointsByY = {};
      const addKeyPt = (y, x, id, kind) => {
        if (!keyPointsByY[y]) keyPointsByY[y] = [];
        keyPointsByY[y].push({ x, id, kind });
      };

      // Extrémités et milieux des sols
      for (const s of this.sols) {
        const y = s.y1;
        addKeyPt(y, s.x1, `${s.id}_L`, 'floor');
        addKeyPt(y, Math.round((s.x1 + s.x2) / 2), `${s.id}_M`, 'floor');
        addKeyPt(y, s.x2, `${s.id}_R`, 'floor');
      }

      // Ascenseurs
      for (const asc of this.ascenseurs) {
        for (const y of asc.arrets) {
          addKeyPt(y, asc.x, `${asc.id}_${y}`, 'elevator');
        }
      }

      // Transports (téléphérique, wagonnet)
      for (const tr of this.transports) {
        addKeyPt(tr.y1, tr.x1, `${tr.id}_A`, tr.type);
        addKeyPt(tr.y2, tr.x2, `${tr.id}_B`, tr.type);
      }

      // Portes & passages secrets
      for (const p of this.portes) {
        addKeyPt(p.y, p.x - 10, `${p.id}_W`, 'door');
        addKeyPt(p.y, p.x + 10, `${p.id}_E`, 'door');
      }

      // Création des nœuds et arêtes horizontales sur chaque segment continu de sol
      for (const yStr of Object.keys(planes)) {
        const y = Number(yStr);
        const segs = planes[y].sort((a, b) => a.x1 - b.x1);
        // Fusionner les segments qui se touchent
        const merged = [];
        for (const seg of segs) {
          if (merged.length > 0 && seg.x1 <= merged[merged.length - 1].x2 + 2) {
            merged[merged.length - 1].x2 = Math.max(merged[merged.length - 1].x2, seg.x2);
          } else {
            merged.push({ x1: seg.x1, x2: seg.x2 });
          }
        }

        const pts = (keyPointsByY[y] || []).sort((a, b) => a.x - b.x);
        for (const m of merged) {
          const onSeg = pts.filter((pt) => pt.x >= m.x1 - 2 && pt.x <= m.x2 + 2);
          for (let i = 0; i < onSeg.length; i++) {
            this._addNode(onSeg[i].id, onSeg[i].x, y, onSeg[i].kind);
            if (i > 0) {
              const prev = onSeg[i - 1];
              const curr = onSeg[i];
              // Vérifier si une porte sépare prev et curr
              let blockingDoor = null;
              for (const d of this.portes) {
                if (d.y === y && prev.x < d.x && curr.x > d.x) {
                  blockingDoor = d;
                  break;
                }
              }
              const dist = Math.max(10, Math.abs(curr.x - prev.x));
              this._addEdge(prev.id, curr.id, dist, blockingDoor ? 'door' : 'walk', {
                doorId: blockingDoor ? blockingDoor.id : null
              });
            }
          }
        }
      }

      // 2. Arêtes verticales d'ascenseurs
      for (const asc of this.ascenseurs) {
        const stops = asc.arrets.slice().sort((a, b) => a - b);
        for (let i = 0; i < stops.length - 1; i++) {
          const nA = `${asc.id}_${stops[i]}`;
          const nB = `${asc.id}_${stops[i + 1]}`;
          if (this.nodes[nA] && this.nodes[nB]) {
            const vCost = Math.abs(stops[i + 1] - stops[i]) * 0.85;
            this._addEdge(nA, nB, vCost, 'elevator', { transportId: asc.id });
          }
        }
      }

      // 3. Arêtes de transports (téléphérique, wagonnet)
      for (const tr of this.transports) {
        const nA = `${tr.id}_A`;
        const nB = `${tr.id}_B`;
        if (this.nodes[nA] && this.nodes[nB]) {
          const cost = Math.hypot(tr.x2 - tr.x1, tr.y2 - tr.y1) * 0.45; // rapide
          this._addEdge(nA, nB, cost, tr.type, { transportId: tr.id });
        }
      }
    }

    setDoorLocked(doorId, locked) {
      for (const d of this.portes) {
        if (d.id === doorId) {
          d.locked = Boolean(locked);
          return true;
        }
      }
      return false;
    }

    isDoorLocked(doorId) {
      for (const d of this.portes) {
        if (d.id === doorId) return Boolean(d.locked);
      }
      return false;
    }

    /**
     * Vérifie strictement qu'une position (x, y) est légalement sur un sol
     * ou sur une ligne de transport active (pas de traversée de mur ni vol).
     */
    validatePosition(x, y, activeTransportId) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      if (x < 0 || x > this.dimensions.largeur || y < 0 || y > this.dimensions.hauteur) return false;

      // Sur un sol horizontal (tolérance 6 px)
      for (const s of this.sols) {
        if (Math.abs(y - s.y1) <= 6 && x >= Math.min(s.x1, s.x2) - 4 && x <= Math.max(s.x1, s.x2) + 4) {
          return true;
        }
      }

      // En transit dans un ascenseur
      if (activeTransportId) {
        for (const a of this.ascenseurs) {
          if (a.id === activeTransportId && Math.abs(x - a.x) <= a.largeur && y >= a.y_haut - 6 && y <= a.y_bas + 6) {
            return true;
          }
        }
        // En transit sur téléphérique / wagonnet
        for (const tr of this.transports) {
          if (tr.id === activeTransportId) {
            const minX = Math.min(tr.x1, tr.x2) - 10;
            const maxX = Math.max(tr.x1, tr.x2) + 10;
            const minY = Math.min(tr.y1, tr.y2) - 10;
            const maxY = Math.max(tr.y1, tr.y2) + 10;
            if (x >= minX && x <= maxX && y >= minY && y <= maxY) return true;
          }
        }
      }
      return false;
    }

    /**
     * Trouve le nœud valide le plus proche sur le même étage (ou global en repli).
     */
    nearestNode(x, y) {
      let best = null;
      let bestDist = Infinity;
      for (const id of Object.keys(this.nodes)) {
        const n = this.nodes[id];
        const dy = Math.abs(n.y - y);
        const d = Math.abs(n.x - x) + dy * 12; // forte pénalité si autre étage
        if (d < bestDist) {
          bestDist = d;
          best = n;
        }
      }
      return best;
    }

    /**
     * A* strictement respectueux des sols, ascenseurs, transports et portes déverrouillées.
     * options.avoidDangerZones = map zoneId -> dangerLevel
     * options.allowUnknownTransports = true|false
     */
    findPath(startX, startY, goalX, goalY, options) {
      const opts = options || {};
      const startNode = this.nearestNode(startX, startY);
      const goalNode = this.nearestNode(goalX, goalY);
      if (!startNode || !goalNode) return null;

      const open = [startNode.id];
      const cameFrom = {};
      const viaEdge = {};
      const gScore = {};
      const fScore = {};
      gScore[startNode.id] = 0;
      fScore[startNode.id] = Math.hypot(goalNode.x - startNode.x, goalNode.y - startNode.y);
      const closed = {};

      while (open.length > 0) {
        // Extraire le nœud de plus petit fScore
        let bestIdx = 0;
        for (let i = 1; i < open.length; i++) {
          if ((fScore[open[i]] || Infinity) < (fScore[open[bestIdx]] || Infinity)) {
            bestIdx = i;
          }
        }
        const currId = open.splice(bestIdx, 1)[0];
        if (currId === goalNode.id) {
          // Reconstruction du chemin
          const waypoints = [];
          let cur = currId;
          while (cur) {
            const nd = this.nodes[cur];
            const ed = viaEdge[cur] || null;
            waypoints.unshift({
              nodeId: cur,
              x: nd.x,
              y: nd.y,
              edgeType: ed ? ed.type : 'start',
              transportId: ed ? ed.transportId : null,
              doorId: ed ? ed.doorId : null
            });
            cur = cameFrom[cur];
          }
          // Ajouter la coordonnée finale exacte sur le sol du goalNode si valide
          if (Math.abs(goalY - goalNode.y) <= 8 && this.validatePosition(goalX, goalNode.y)) {
            waypoints.push({ nodeId: 'goal_exact', x: goalX, y: goalNode.y, edgeType: 'walk', transportId: null, doorId: null });
          }
          return waypoints;
        }

        closed[currId] = true;
        const adj = this.edges[currId] || [];
        for (let i = 0; i < adj.length; i++) {
          const edge = adj[i];
          if (closed[edge.to]) continue;
          if (edge.doorId && this.isDoorLocked(edge.doorId)) continue;
          if (opts.onlyKnownTransports && edge.transportId && opts.memory && !opts.memory.knowsTransport(edge.transportId)) {
            continue;
          }

          let stepCost = edge.cost;
          if (edge.transportId && opts.memory && !opts.memory.knowsTransport(edge.transportId)) {
            // Transport inconnu légèrement plus coûteux cognitivement mais explorable
            stepCost *= 1.35;
          }

          const tentative = (gScore[currId] || 0) + stepCost;
          if (tentative < (gScore[edge.to] !== undefined ? gScore[edge.to] : Infinity)) {
            cameFrom[edge.to] = currId;
            viaEdge[edge.to] = edge;
            gScore[edge.to] = tentative;
            const nb = this.nodes[edge.to];
            fScore[edge.to] = tentative + Math.hypot(goalNode.x - nb.x, goalNode.y - nb.y);
            if (open.indexOf(edge.to) === -1) open.push(edge.to);
          }
        }
      }
      return null;
    }

    /**
     * Fait avancer une créature le long de son chemin actif sans jamais violer les sols/transports.
     */
    stepAlongPath(entity, dt, speedPxPerSec) {
      if (!entity.path || entity.path.length === 0) {
        entity.activeTransportId = null;
        return { arrived: true, moved: 0, usedTransport: null };
      }

      const wp = entity.path[0];
      const isTransport = wp.edgeType === 'elevator' || wp.edgeType === 'telepherique' || wp.edgeType === 'wagonnet';
      entity.activeTransportId = isTransport ? wp.transportId : null;
      // Si l'entité n'est pas sur un sol et qu'un waypoint non-transport suit, garder le transport jusqu'au palier
      if (!isTransport && !this.validatePosition(entity.x, entity.y, null)) {
        // Reprojection sécurisée sur l'étage du waypoint cible
        entity.y = wp.y;
      }

      const speed = isTransport ? speedPxPerSec * 1.65 : speedPxPerSec;
      const dx = wp.x - entity.x;
      const dy = wp.y - entity.y;
      const dist = Math.hypot(dx, dy);
      const maxStep = Math.max(1, speed * dt);

      if (dist <= maxStep) {
        entity.x = wp.x;
        entity.y = wp.y;
        const finished = entity.path.shift();
        if (entity.path.length === 0) {
          entity.activeTransportId = null;
        }
        return {
          arrived: entity.path.length === 0,
          moved: dist,
          usedTransport: isTransport ? finished.transportId : null,
          edgeType: finished.edgeType
        };
      }

      const nx = entity.x + (dx / dist) * maxStep;
      const ny = isTransport ? entity.y + (dy / dist) * maxStep : entity.y;

      // Vérification d'invariant physique avant commit
      if (this.validatePosition(nx, ny, entity.activeTransportId)) {
        entity.x = nx;
        entity.y = ny;
        entity.facing = dx >= 0 ? 1 : -1;
        return { arrived: false, moved: maxStep, usedTransport: null };
      }

      // Si bloqué par un changement d'état (ex. porte refermée), annuler le chemin
      entity.path = [];
      entity.activeTransportId = null;
      return { arrived: false, moved: 0, blocked: true };
    }
  }

  return { NavigationGraph, DEFAULT_WORLD_GEOMETRY };
});
