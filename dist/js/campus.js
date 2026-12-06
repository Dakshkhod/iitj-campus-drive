import { clamp, closestOnSegment, extent, Grid, heading, pointInPolygon, project } from './geo.js';
import { createCampusInteriors, OPEN_VENUE_IDS } from './interiors-data.js';
import { createShamiyanaLayout, SHAMIYANA_STORE_IDS } from './shamiyana-data.js';
import { footprintBounds, footprintHits } from './footprint.js';

const roadPaths = feature => feature.geometry.type === 'LineString' ? [feature.geometry.coordinates]
  : feature.geometry.type === 'MultiLineString' ? feature.geometry.coordinates : [];
const polygons = feature => feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates]
  : feature.geometry.type === 'MultiPolygon' ? feature.geometry.coordinates : [];
const denied = value => ['no', 'private'].includes(value);
const pathTypes = ['footway', 'path', 'pedestrian', 'cycleway', 'steps', 'corridor', 'bridleway'];
// Mapped links that pass through the campus wall where there is no gate. Service road 767907669 runs from
// the sports fields out to the highway beside the Balaji Shiv temple; the wall is closed there, so the
// road stops at its junction with the perimeter road instead of reaching the highway.
const WALLED_OFF = new Set(['767907669']);
// Carriageway widths in metres. Campus roads run a little wider than bare OSM defaults so two vehicles pass comfortably.
const ROAD_WIDTH = {
  trunk: 14, trunk_link: 8, primary: 12, secondary: 11, tertiary: 10, residential: 9, unclassified: 8.5,
  living_street: 7, service: 6.4, cycleway: 3.4, footway: 2.6, pedestrian: 4.6, path: 2.2, track: 4.8, steps: 2.4
};

function widthFor(props) {
  const explicit = Number.parseFloat(props.width);
  if (explicit > 0) return Math.min(24, explicit);
  const lanes = Number.parseInt(props.lanes, 10);
  if (!pathTypes.includes(props.highway_type) && lanes > 0) return Math.min(22, Math.max(ROAD_WIDTH[props.highway_type] || 0, lanes * 3.5 + 1));
  if (props.service === 'parking_aisle') return 5.4;
  return ROAD_WIDTH[props.highway_type] || 5;
}

function allowed(road, mode) {
  if (mode === 'car' || mode === 'scooter') return road.drive;
  if (mode === 'cycle') return road.cycle;
  return road.foot;
}

function projectPolygons(features) {
  return features.flatMap(feature => polygons(feature).filter(poly => poly[0]?.length > 3).map(poly => ({
    rings: poly.map(ring => ring.map(project)), props: feature.properties
  })));
}

export class Campus {
  // footprints: collision outlines sliced from the 3D building models (data/footprints.json).
  constructor(map, supplement = {}, footprints = []) {
    const knownPlaces = new Set(map.places.map(place => String(place.id)));
    this.places = map.places.concat((supplement.places || []).filter(place => !knownPlaces.has(String(place.id))))
      .map(place => String(place.id) === '1412504066' ? { ...place, name: 'Tealogy · Just Coffee' } : place);
    this.entrances = map.entrances;
    const university = map.areas.filter(feature => ['603118968', '603118969'].includes(String(feature.properties.osm_id)));
    this.boundaries = projectPolygons(university);
    this.bounds = extent(this.boundaries.flatMap(({ rings }) => rings[0]));
    this.buildings = projectPolygons(map.buildings).filter(building => !/^proposed/i.test(building.props.name || ''));
    this.greens = projectPolygons(map.greens);
    const knownAreas = new Set(map.areas.map(feature => String(feature.properties.osm_id)));
    const areas = map.areas.concat((supplement.areas || []).filter(feature => !knownAreas.has(String(feature.properties.osm_id))));
    this.areas = projectPolygons(areas).filter(area => !university.some(feature => feature.properties === area.props));
    this.crossings = (supplement.crossings || []).map(({ lng, lat }) => project([lng, lat]));
    this.berms = projectPolygons(map.berms);
    this.trees = map.trees;
    this.roadGrid = new Grid(56);
    this.obstacles = new Grid(42);
    this.roads = [];
    this.segments = [];
    this.nodes = new Map();
    const knownRoads = new Set(map.roads.map(feature => String(feature.properties.osm_id)));
    const roads = map.roads.concat((supplement.roads || []).filter(feature => !knownRoads.has(String(feature.properties.osm_id))));
    this.addRoads(roads);
    this.shamiyana = createShamiyanaLayout(this.buildings);
    this.activeInterior = null;
    this.addObstacles(footprints);
    this.interiors = createCampusInteriors(this);
    this.destinations = this.createDestinations();
  }

  addRoads(features) {
    const nodeFor = coordinate => {
      const id = coordinate.map(value => Math.round(value * 1e6)).join(',');
      if (!this.nodes.has(id)) this.nodes.set(id, { point: project(coordinate), links: [] });
      return this.nodes.get(id);
    };
    for (const feature of features) {
      const props = feature.properties;
      const type = props.highway_type || props.highway;
      if (!type || ['proposed', 'construction', 'raceway'].includes(type)) continue;
      const path = pathTypes.includes(type);
      const drive = !path && props.vehicle_access !== 'no' && !denied(props.motorcar) &&
        !denied(props.motor_vehicle) && !denied(props.vehicle) && !denied(props.access);
      const foot = props.walk_access !== 'no' && !denied(props.foot) && (!denied(props.access) || props.foot === 'yes');
      const cycle = type !== 'steps' && !denied(props.bicycle) && !denied(props.access) &&
        (!/^(trunk|motorway)/.test(type) || props.bicycle === 'yes') && (foot || drive || !!props.bicycle);
      for (let coordinates of roadPaths(feature)) {
        if (WALLED_OFF.has(String(props.osm_id))) coordinates = coordinates.slice(0, -1);
        if (coordinates.length < 2) continue;
        const first = coordinates[0], last = coordinates.at(-1);
        const closed = first[0] === last[0] && first[1] === last[1];
        const points = coordinates.map(project);
        const road = { points, props, type, path, drive, foot, cycle, width: this.fitWidth(points, widthFor(props), props, drive), closed };
        this.roads.push(road);
        for (let i = 1; i < road.points.length; i++) {
          const a = road.points[i - 1], b = road.points[i];
          const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (length < 0.015) continue;
          const from = nodeFor(coordinates[i - 1]), to = nodeFor(coordinates[i]);
          const segment = { a, b, from, to, length, road };
          this.segments.push(segment);
          const [x0, z0, x1, z1] = extent([a, b]);
          const margin = road.width / 2 + 3;
          this.roadGrid.add([x0 - margin, z0 - margin, x1 + margin, z1 + margin], segment);
          const backward = String(props.oneway) === '-1';
          const forward = ['yes', '1', 'true'].includes(String(props.oneway)) || props.junction === 'roundabout';
          from.links.push({ to, length, road, against: backward });
          to.links.push({ to: from, length, road, against: forward && !backward });
        }
      }
    }
  }

  // The widened carriageways must not run into buildings. Where a road squeezes past a footprint it is
  // narrowed (to ~80% at most, about the plain OSM default). Stubs that end at an entrance are ignored.
  fitWidth(points, width, props, drive) {
    if (!drive || Number.parseFloat(props.width) > 0) return width;
    if (!this.footprints) {
      // Outlines filed by 32 m cell, each in every cell within 24 m (the widest road) of it, so a point
      // only checks the buildings around it instead of every building on campus.
      this.footprints = new Map();
      for (const { rings } of this.buildings) {
        const entry = { ring: rings[0], rings, box: extent(rings[0]) };
        const [x0, z0, x1, z1] = entry.box;
        for (let cx = Math.floor((x0 - 24) / 32); cx <= Math.floor((x1 + 24) / 32); cx++) {
          for (let cz = Math.floor((z0 - 24) / 32); cz <= Math.floor((z1 + 24) / 32); cz++) {
            const key = cx + ',' + cz;
            if (!this.footprints.has(key)) this.footprints.set(key, []);
            this.footprints.get(key).push(entry);
          }
        }
      }
    }
    const everything = width > 24 ? [...new Set([...this.footprints.values()].flat())] : null;
    let gap = Infinity;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const steps = Math.max(1, Math.ceil(length / 1.5));
      for (let step = 0; step <= steps; step++) {
        const x = a[0] + (b[0] - a[0]) * step / steps, z = a[1] + (b[1] - a[1]) * step / steps;
        const nearby = everything || this.footprints.get(Math.floor(x / 32) + ',' + Math.floor(z / 32)) || [];
        for (const { ring, rings, box } of nearby) {
          if (x < box[0] - width || x > box[2] + width || z < box[1] - width || z > box[3] + width) continue;
          if (pointInPolygon(x, z, rings)) continue;
          let d = Infinity;
          for (let k = 1; k < ring.length; k++) d = Math.min(d, closestOnSegment(x, z, ring[k - 1], ring[k]).d);
          if (d > 1.5) gap = Math.min(gap, d);
        }
      }
    }
    return clamp(2 * (gap - .6), Math.max(4.2, width * .8), width);
  }

  addObstacles(footprints) {
    // A building drawn as a hand-built 3D model collides as that model's own outline, not the map's
    // outline, which can be quite different: otherwise the car drives into parts of the model and bumps
    // into walls that aren't there.
    const modelled = new Set();
    for (const footprint of footprints) {
      if (/^berm-/.test(footprint.id) || footprint.replaces.some(id => SHAMIYANA_STORE_IDS.has(id) || OPEN_VENUE_IDS.has(id))) continue;
      for (const id of footprint.replaces) modelled.add(id);
      const [left, top, right, bottom] = footprintBounds(footprint);
      this.obstacles.add([left - 4, top - 4, right + 4, bottom + 4], { footprint, props: { model: footprint.id } });
    }
    for (const item of [...this.buildings, ...this.berms]) {
      const id = String(item.props.osm_id);
      if (SHAMIYANA_STORE_IDS.has(id) || OPEN_VENUE_IDS.has(id) || modelled.has(id)) continue;
      const [left, top, right, bottom] = extent(item.rings[0]);
      this.obstacles.add([left - 4, top - 4, right + 4, bottom + 4], item);
    }
    const tree = project([73.1141633, 26.4692796]);
    this.roundabout = { x: tree[0], z: tree[1], radius: 31.5 };
  }

  enterInterior(portal) {
    this.activeInterior = portal || null;
  }

  exitInterior() {
    this.activeInterior = null;
  }

  elevation(x, z, currentY = 0) {
    if (this.activeInterior) return 0;
    return this.shamiyana ? this.shamiyana.elevation(x, z, currentY) : 0;
  }

  blocked(x, z, radius = .28, elevation = 0) {
    if (this.activeInterior) return this.activeInterior.insideZoneBlocked(x, z, radius);
    const dx = x - this.roundabout.x, dz = z - this.roundabout.z;
    if (Math.hypot(dx, dz) < this.roundabout.radius + radius) return true;
    if (this.shamiyana?.blocked(x, z, radius, elevation)) return true;
    if (this.interiors?.isInsideOpenVenue(x, z)) return this.interiors.openVenueBlocked(x, z, radius);
    if (this.interiors?.openVenueBlocked(x, z, radius)) return true;
    for (const { rings, props, footprint } of this.obstacles.at(x, z)) {
      if (footprint) {
        if (footprintHits(footprint, x, z, radius)) return true;
        continue;
      }
      // The mapped ribbons include their gate aprons. Let players pass on a
      // mapped road where it crosses an earthwork.
      if (props.berm_type && this.surface(x, z).name !== 'DESERT') continue;
      if (pointInPolygon(x, z, rings)) return true;
      for (const ring of rings) for (let i = 0; i < ring.length; i++) {
        if (closestOnSegment(x, z, ring[i], ring[(i + 1) % ring.length]).d < radius) return true;
      }
    }
    return false;
  }

  inside(x, z) {
    const [left, top, right, bottom] = this.bounds;
    if (x < left - 75 || x > right + 75 || z < top - 75 || z > bottom + 75) return false;
    if (this.boundaries.some(({ rings }) => pointInPolygon(x, z, rings))) return true;
    const surface = this.surface(x, z);
    if (surface.segment) return true;
    return this.boundaries.some(({ rings }) => rings[0].some((a, i, ring) => closestOnSegment(x, z, a, ring[(i + 1) % ring.length]).d < 30));
  }

  surface(x, z) {
    let best = null;
    for (const segment of this.roadGrid.at(x, z)) {
      const { road } = segment;
      const d = closestOnSegment(x, z, segment.a, segment.b).d;
      if (d <= road.width / 2 + .4 && (!best || (road.path === best.segment.road.path ? d < best.d : !road.path))) {
        best = { segment, d, name: road.type === 'track' ? 'TRACK' : road.path ? 'PATH' : 'ROAD' };
      }
    }
    return best || { name: 'DESERT' };
  }

  nearest(x, z, mode, safe = false) {
    let best = null;
    for (const segment of this.segments) {
      if (!allowed(segment.road, mode)) continue;
      const point = closestOnSegment(x, z, segment.a, segment.b);
      if (best && point.d >= best.d) continue;
      if (safe && (!this.inside(point.x, point.z) || this.blocked(point.x, point.z, 1.1))) continue;
      best = { ...point, segment };
    }
    return best;
  }

  route(from, destination, mode) {
    const start = this.nearest(from.x, from.z, mode);
    const end = this.nearest(destination.x, destination.z, mode);
    if (!start || !end) return [];
    const startPoint = [start.x, start.z];
    const endPoint = [end.x, end.z];
    if (start.segment === end.segment) return [startPoint, endPoint];
    const graphStart = start.t < .5 ? start.segment.from : start.segment.to;
    const graphEnd = end.t < .5 ? end.segment.from : end.segment.to;
    const queue = new MinHeap();
    const costs = new Map([[graphStart, 0]]);
    const previous = new Map();
    const estimate = node => Math.hypot(node.point[0] - end.x, node.point[1] - end.z);
    queue.push({ node: graphStart, priority: estimate(graphStart), cost: 0 });
    while (queue.size) {
      const { node, cost } = queue.pop();
      if (cost !== costs.get(node)) continue;
      if (node === graphEnd) {
        const result = [endPoint];
        for (let step = node; step; step = previous.get(step)) result.push(step.point);
        return result.concat([startPoint]).reverse();
      }
      for (const link of node.links) {
        const motorVehicle = mode === 'car' || mode === 'scooter';
        if (!allowed(link.road, mode) || (motorVehicle && link.against)) continue;
        const next = cost + link.length;
        if (next >= (costs.get(link.to) ?? Infinity)) continue;
        costs.set(link.to, next);
        previous.set(link.to, node);
        queue.push({ node: link.to, priority: next + estimate(link.to), cost: next });
      }
    }
    return [];
  }

  createDestinations() {
    const destinations = [
      ['brain', 'Brain Tree', 'Public art', 73.1141633, 26.4692796, 'The roundabout sculpture welcomes you to the academic campus.'],
      ['fountain', 'IITJ Fountain', 'Administration', 73.1136467, 26.4704637, 'Find the fountain on the approach to the administration buildings.'],
      ['library', 'Library', 'Academic core', 73.1134392, 26.4716067, 'The sandstone library sits next to the Computer Centre.'],
      ['lhc', 'Lecture Hall Complex', 'Academic core', 73.1140537, 26.4729920, 'Head to the lecture halls between the academic and hostel areas.'],
      ['mess', 'New Mess', 'Hostel district', 73.1173849, 26.4730185, 'Follow the hostel roads east to the dining block.'],
      ['akash', 'Akash Sports Complex', 'Sports district', 73.1194460, 26.4767676, 'Find the sports complex on the eastern side of campus.'],
      ['civil', 'Civil Engineering', 'North campus', 73.1152006, 26.4801093, 'Go north to the civil engineering department.'],
      ['neem', 'Neem Café', 'South campus', 73.1119112, 26.4661077, 'Head southwest to the café near the faculty housing.']
    ].map(([id, name, zone, lng, lat, description]) => {
      const [x, z] = project([lng, lat]);
      const entrance = this.entrances[name === 'Library' ? 'Library and Computer Centre' : name];
      const [ax, az] = id === 'brain' ? [x - 38, z - 22] : entrance ? project([entrance.lng, entrance.lat]) : [x, z];
      const access = this.nearest(ax, az, 'car', true) || this.nearest(ax, az, 'walk', true);
      return { id, name, zone, lng, lat, x, z, marker: { x: access.x, z: access.z }, description };
    });
    return destinations;
  }

  placeDestination(place, mode) {
    const [x, z] = project([place.lng, place.lat]);
    const entrance = this.entrances[place.name];
    const [ax, az] = entrance ? project([entrance.lng, entrance.lat]) : [x, z];
    const access = this.nearest(ax, az, mode, true);
    return { ...place, x, z, marker: access ? { x: access.x, z: access.z } : { x, z } };
  }

  trialSpawn(first, second) {
    const forward = heading(second.z === first.z && second.x === first.x ? 1 : second.x - first.x, second.z - first.z);
    let best = null;
    for (let i = 0; i < 16; i++) {
      const direction = forward + (i / 16) * Math.PI * 2;
      const from = { x: first.x - Math.sin(direction) * 38, z: first.z + Math.cos(direction) * 38 };
      const candidate = this.spawn(from, 'car', direction);
      const gap = Math.hypot(candidate.x - first.x, candidate.z - first.z);
      if (gap < 20 || gap > 65 || (best && Math.abs(gap - 34) >= best.error)) continue;
      const route = this.route(candidate, first, 'car');
      if (route.length < 2) continue;
      const ahead = route.find(point => Math.hypot(point[0] - candidate.x, point[1] - candidate.z) > 3);
      if (!ahead) continue;
      best = { point: { ...candidate, yaw: heading(ahead[0] - candidate.x, ahead[1] - candidate.z) }, error: Math.abs(gap - 34) };
    }
    return best?.point || this.spawn({ x: first.x - 42, z: first.z + 42 }, 'car', forward);
  }

  spawn(point, mode, preferredHeading) {
    const access = this.nearest(point.x, point.z, mode, true);
    if (!access) return { x: point.x, z: point.z, yaw: preferredHeading || 0 };
    const { a, b } = access.segment;
    let direction = heading(b[0] - a[0], b[1] - a[1]);
    if (preferredHeading !== undefined && Math.cos(direction - preferredHeading) < 0) direction += Math.PI;
    return { x: access.x, z: access.z, yaw: direction };
  }
}

class MinHeap {
  items = [];
  get size() { return this.items.length; }

  push(value) {
    const items = this.items;
    let i = items.length;
    items.push(value);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent].priority <= value.priority) break;
      items[i] = items[parent];
      i = parent;
    }
    items[i] = value;
  }

  pop() {
    const items = this.items;
    const first = items[0], tail = items.pop();
    if (!items.length) return first;
    let i = 0;
    while (i * 2 + 1 < items.length) {
      let child = i * 2 + 1;
      if (child + 1 < items.length && items[child + 1].priority < items[child].priority) child++;
      if (tail.priority <= items[child].priority) break;
      items[i] = items[child];
      i = child;
    }
    items[i] = tail;
    return first;
  }
}