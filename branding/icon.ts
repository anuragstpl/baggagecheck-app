// App icon subject: the checkpoint officer, chin in hand, eyeing the bag in front of them.
import * as THREE from "three";
import { INK, Person, loadModel, randomLook } from "../src/cast";
import { num, q, seat, stage } from "./icon-kit";

const st = stage(INK, { pos: [0, 0.85, 2.2], at: [0, 0.74, 0], fov: 30 });
const [person, items] = await Promise.all([loadModel("/models/person.glb"), loadModel("/models/items.glb")]);
const look = randomLook(5, { skin: "#eec4a6", hair: "hair_short", hairColor: "#3b2417", top: "top_long", topColor: "#33425b",
  bottom: "trousers", bottomColor: "#2b3240", extras: ["cap"], extraColor: "#1f2733", height: 1, width: 1 });
const p = new Person(person, look);
p.setMood((q.get("mood") as "happy") ?? "happy");
st.scene.add(p.root);
p.root.rotation.y = num("ry", -0.2);
p.play(q.get("clip") ?? "think", 0.01);
p.mixer.update(0.02);
p.mixer.update(num("t", 0.8));
const bag = new THREE.Group();
for (const n of ["bag_shell", "bag_rails", "bag_handle", "bag_zip"]) {
  const o = items.scene.getObjectByName(n)?.clone(true);
  if (o) { o.visible = true; bag.add(o); }
}
const b = seat(bag);
b.scale.setScalar(num("bags", 1.6));
b.position.set(num("bx", 0.05), num("by", 0.2), num("bz", 0.45));
b.rotation.y = num("bry", 0.5);
st.scene.add(b);
// a few things packed in it: a teddy, a banana and a rubber duck-yellow bottle
const inside = (q.get("inside") ?? "teddy_body,teddy_eyes,banana").split(",").filter(Boolean);
const SPOT: Record<string, [number, number, number, number]> = {
  teddy_body: [-0.15, 0.03, 0.01, 1.4], teddy_eyes: [-0.15, 0.03, 0.01, 1.4], banana: [0.16, 0.03, 0.02, 1.3],
  crab_body: [0.02, 0.04, 0.02, 1.8], crab_legs: [0.02, 0.04, 0.02, 1.8], crab_claws: [0.02, 0.04, 0.02, 1.8],
};
const bagBox = new THREE.Box3().setFromObject(b.children[0]);
for (const n of inside) {
  const o = items.scene.getObjectByName(n)?.clone(true);
  if (!o) continue;
  o.visible = true;
  const [x, y, z, k] = SPOT[n] ?? [0, 0.03, 0, 1];
  o.position.add(new THREE.Vector3(x, bagBox.min.y + y, z));
  o.scale.multiplyScalar(k);
  b.children[0].add(o);
}
st.render();
