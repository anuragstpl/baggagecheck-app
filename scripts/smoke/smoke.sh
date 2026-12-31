#!/usr/bin/env bash
# Smoke test on an emulator: the title with the checkpoint in 3D, a whole first shift played by the rules (one
# traveller judged wrong), the results, upgrades and the rulebook.
PKG=com.anuragstpl.baggagecheck
source "$(dirname "$0")/${SMOKE_HEAD:-head.sh}"
shot 01-title
connect
js "JSON.stringify({banner: getComputedStyle(document.documentElement).getPropertyValue('--banner'), top: getComputedStyle(document.documentElement).getPropertyValue('--top'), text: __g.text().slice(0,80), gl: !!document.createElement('canvas').getContext('webgl2')})"
js "(async()=>{ const r = await __g.auto(1, [], 2, 400); await new Promise(r=>setTimeout(r,1500)); return r })()"
shot 02-papers
js "(async()=>{ const r = await __g.auto(1, [1], -1, 300); return r.slice(0,200) })()"
shot 03-results
js "(async()=>{ __g.go.upgrades(); await new Promise(r=>setTimeout(r,1500)); return __g.text().slice(0,200) })()"
shot 04-upgrades
js "(async()=>{ __g.go.rules(); await new Promise(r=>setTimeout(r,1500)); return __g.text().slice(0,200) })()"
shot 05-rulebook
js "(async()=>{ __g.go.title(); await new Promise(r=>setTimeout(r,5000)); return __g.text().slice(0,120) })()"
shot 06-title
finish
