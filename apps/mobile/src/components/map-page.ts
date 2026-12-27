// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import type { Settings } from '@/lib/settings';

export type Pin = { id: string; name: string; latitude: number; longitude: number; strong: boolean };
export type MapProps = { style: NonNullable<Settings['map']>; center: { latitude: number; longitude: number }; pins: Pin[]; onPick: (id: string) => void };

const VERSION = '5.24.2';
const CDN = `https://cdn.jsdelivr.net/npm/maplibre-gl@${VERSION}/dist/maplibre-gl`;

/** Safe to place inside a script tag. */
const json = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');

// Ordinary map colours, because people already know how to read them.
const MAP = { land: '#f5f3ef', built: '#eceae5', green: '#cdebc5', sand: '#faf0cf', water: '#9cd3f0', building: '#e4e1da', edge: '#d5d1c9', road: '#ffffff', main: '#fce2a0', mainEdge: '#efc564', motorway: '#f9c26b', motorwayEdge: '#e39a35', rail: '#c3c0ba', words: '#4d5156', waterWords: '#3b7fa6', greenWords: '#3f7d4a' };

/** A familiar street map from free OpenStreetMap tiles: blue water, green parks, yellow main roads. */
function drawing(style: MapProps['style']) {
  const from = (layer: string) => ({ source: 'streets', 'source-layer': layer });
  const is = (field: string, ...values: string[]) => ['in', ['get', field], ['literal', values]];
  const fill = (id: string, layer: string, color: string, filter?: unknown) => ({ id, type: 'fill', ...from(layer), paint: { 'fill-color': color }, ...(filter ? { filter } : {}) });
  const width = (small: number, big: number) => ['interpolate', ['exponential', 1.5], ['zoom'], 11, small, 18, big];
  const line = (id: string, color: string, small: number, big: number, classes: string[]) => ({
    id, type: 'line', ...from('transportation'), filter: is('class', ...classes),
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width(small, big) },
  });
  const words = (id: string, layer: string, color: string, size: unknown, more: object = {}, filter?: unknown) => ({
    id, type: 'symbol', ...from(layer), ...(filter ? { filter } : {}),
    layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': size, 'text-max-width': 8, ...more },
    paint: { 'text-color': color, 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
  });
  const [lanes, streets, main, motorway] = [['minor', 'service', 'track'], ['secondary', 'tertiary'], ['primary', 'trunk'], ['motorway']];
  return {
    version: 8, glyphs: style.glyphs, sources: { streets: { type: 'vector', url: style.tiles, attribution: style.credit } },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': MAP.land } },
      fill('built', 'landuse', MAP.built, is('class', 'residential', 'commercial', 'industrial', 'retail')),
      fill('grass', 'landcover', MAP.green, is('class', 'grass', 'wood')), fill('sand', 'landcover', MAP.sand, is('class', 'sand')), fill('parks', 'park', MAP.green),
      fill('water', 'water', MAP.water),
      { id: 'streams', type: 'line', ...from('waterway'), paint: { 'line-color': MAP.water, 'line-width': 1.5 } },
      fill('buildings', 'building', MAP.building),
      { id: 'paths', type: 'line', ...from('transportation'), minzoom: 14, filter: is('class', 'path'), paint: { 'line-color': MAP.edge, 'line-width': 1.4, 'line-dasharray': [2, 1.5] } },
      line('lanes-edge', MAP.edge, 0.9, 14, lanes), line('streets-edge', MAP.edge, 2.4, 22, streets), line('main-edge', MAP.mainEdge, 3.2, 28, main), line('motorway-edge', MAP.motorwayEdge, 3.6, 30, motorway),
      line('lanes', MAP.road, 0.5, 12, lanes), line('streets', MAP.road, 1.6, 19.5, streets), line('main', MAP.main, 2.4, 25, main), line('motorway', MAP.motorway, 2.8, 27, motorway),
      { id: 'rail', type: 'line', ...from('transportation'), filter: is('class', 'rail', 'transit'), paint: { 'line-color': MAP.rail, 'line-width': 1.6 } },
      words('street-names', 'transportation_name', MAP.words, 12, { 'symbol-placement': 'line' }),
      words('water-names', 'water_name', MAP.waterWords, 13), words('park-names', 'park', MAP.greenWords, 12),
      { ...words('sights', 'poi', '#7a5b45', 11.5, { 'text-offset': [0, 0.8] }, ['<=', ['get', 'rank'], 12]), minzoom: 14.5 },
      words('places', 'place', '#3c4043', ['interpolate', ['linear'], ['zoom'], 10, 13, 15, 16]),
    ],
  };
}

/** The page inside the map. It only draws; every tap goes back to the app. */
export function mapPage({ style, center }: Pick<MapProps, 'style' | 'center'>): string {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="${CDN}.css" integrity="sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK" crossorigin="anonymous">
<style>html,body,#map{height:100%;margin:0;background:#f5f3ef}
.pin{border:3px solid ${palette.white};border-radius:99px;background:linear-gradient(120deg,#ffb877,${palette.apricot});color:${palette.ink};box-shadow:0 3px 10px rgba(46,31,24,.28);transition:scale .25s cubic-bezier(.2,1.4,.4,1);font:600 14px system-ui,sans-serif;padding:9px 15px;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;animation:pop .45s cubic-bezier(.2,1.4,.4,1) backwards}
.pin.strong{background:linear-gradient(120deg,${palette.clay},#c75a33);color:${palette.white}}.pin:active{scale:.94}.pin.on{scale:1.12;z-index:2}
@keyframes pop{from{opacity:0;scale:.4}}@media(prefers-reduced-motion:reduce){.pin{animation:none}}
#off{display:none;position:absolute;inset:0;place-content:center;text-align:center;padding:24px;color:${palette.ink};font:500 16px system-ui,sans-serif}
.maplibregl-ctrl-bottom-right{bottom:auto;top:128px}.maplibregl-ctrl-attrib{font-size:10px}</style></head><body><div id="map"></div><div id="off">The map cannot draw here. Pick a place from the list below.</div>
<script src="${CDN}.js" integrity="sha384-X6kbdejl82fAIaiA17OIV7LfhWyT6rQvwuUjE6h1+vcrMM+DMjVkzy6lgHDrNksF" crossorigin="anonymous"></script>
<script>
var tell=function(m){window.ReactNativeWebView?window.ReactNativeWebView.postMessage(m):parent.postMessage(m,'*')};
function off(){document.getElementById('off').style.display='grid'}
if(!window.maplibregl)off();else try{
var map=new maplibregl.Map({container:'map',style:${json(drawing(style))},center:${json([center.longitude, center.latitude])},zoom:14.500,attributionControl:{compact:false}});
// The search box and the panel cover the edges, so the middle is higher up.
map.setPadding({top:130,bottom:innerHeight*.5,left:20,right:20});
var pins=[],moved=false;map.on('dragstart',function(){moved=true});
window.showPins=function(list){pins.forEach(function(p){p.remove()});pins=list.map(function(p){
var b=document.createElement('button');b.className='pin'+(p.strong?' strong':'');b.textContent=p.name;
b.onclick=function(){document.querySelectorAll('.pin.on').forEach(function(o){o.classList.remove('on')});b.classList.add('on');tell(p.id)};
var m=new maplibregl.Marker({element:b}).setLngLat([p.longitude,p.latitude]).addTo(map);b.setAttribute('aria-label',p.name);return m});
if(list.length&&!moved){var box=new maplibregl.LngLatBounds();list.slice(0,12).forEach(function(p){box.extend([p.longitude,p.latitude])});map.fitBounds(box,{maxZoom:15,padding:{top:40,bottom:20,left:70,right:70}})}};
window.goTo=function(c){moved=false;map.flyTo({center:[c.longitude,c.latitude],zoom:14.500})};
addEventListener('message',function(e){if(e.data&&e.data.pins)showPins(e.data.pins);if(e.data&&e.data.center)goTo(e.data.center)});
tell('ready')}catch(e){off()}
</script></body></html>`;
}
