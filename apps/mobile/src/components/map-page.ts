// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import type { Settings } from '@/lib/settings';

export type Pin = { id: string; name: string; latitude: number; longitude: number; strong: boolean };
export type MapProps = { style: NonNullable<Settings['map']>; center: { latitude: number; longitude: number }; pins: Pin[]; onPick: (id: string) => void };

const VERSION = '5.24.2';
const CDN = `https://cdn.jsdelivr.net/npm/maplibre-gl@${VERSION}/dist/maplibre-gl`;

/** Safe to place inside a script tag. */
const json = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');

/** Our own map drawing: mocha, vanilla and white, from free OpenStreetMap tiles. */
function drawing(style: MapProps['style']) {
  const fill = (id: string, layer: string, color: string, filter?: unknown) =>
    ({ id, type: 'fill', source: 'roads', 'source-layer': layer, paint: { 'fill-color': color }, ...(filter ? { filter } : {}) });
  const width = (small: number, big: number) => ['interpolate', ['exponential', 1.5], ['zoom'], 11, small, 18, big];
  const road = (id: string, classes: string[], small: number, big: number) => ({
    id, type: 'line', source: 'roads', 'source-layer': 'transportation', filter: ['in', ['get', 'class'], ['literal', classes]],
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': palette.white, 'line-width': width(small, big) },
  });
  const words = (id: string, layer: string, size: number, more: object = {}) => ({
    id, type: 'symbol', source: 'roads', 'source-layer': layer,
    layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': size, ...more },
    paint: { 'text-color': palette.muted, 'text-halo-color': palette.foam, 'text-halo-width': 1.4 },
  });
  return {
    version: 8, glyphs: style.glyphs, sources: { roads: { type: 'vector', url: style.tiles, attribution: style.credit } },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': palette.foam } },
      fill('green', 'landcover', palette.cream), fill('parks', 'park', palette.cream),
      fill('water', 'water', palette.vanilla), fill('buildings', 'building', palette.biscuit),
      road('lanes', ['minor', 'service', 'track', 'path'], 0.6, 12), road('streets', ['secondary', 'tertiary'], 1.6, 20), road('main', ['primary', 'trunk', 'motorway'], 2.4, 26),
      words('street-names', 'transportation_name', 12, { 'symbol-placement': 'line' }), words('places', 'place', 14),
    ],
  };
}

/** The page inside the map. It only draws; every tap goes back to the app. */
export function mapPage({ style, center }: Pick<MapProps, 'style' | 'center'>): string {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="${CDN}.css" integrity="sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK" crossorigin="anonymous">
<style>html,body,#map{height:100%;margin:0;background:${palette.foam}}
.pin{border:3px solid ${palette.white};border-radius:99px;background:${palette.latte};color:${palette.white};font:600 14px system-ui,sans-serif;padding:9px 15px;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;animation:pop .45s cubic-bezier(.2,1.4,.4,1) backwards}
.pin.strong{background:${palette.espresso}}.pin.on{outline:3px solid ${palette.vanilla}}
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
