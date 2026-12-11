// Skating on ice (all games): from a standstill you only pick up speed slowly, then it builds quickly up to a cap
// that is faster than walking. Very little friction: you glide on when you let go, and turning carves wide.
export const ICE = {      // (ICE_DEF below)
  cap: 9.5,        // top skating speed (walking is 3.4-5.2)
  startAcc: 1.6,   // acceleration from a standstill (slow first push)
  maxAcc: 14,      // acceleration once you're moving (quick)
  rampSpeed: 2.5,  // speed at which the full acceleration is reached
  brake: 6,        // pushing against your motion
  carve: 3.5,      // sideways speed lost per second while steering
  glide: 0.7,      // friction when you let go
};
const ICE_DEF = ICE;

// vel: {x, z} (changed in place). wishX/Z: wanted direction (length 0..1). capScale: 1 normal, <1 crouching/slow.
// tune: optional numbers to use instead of ICE (the Christmas Market builds speed more gently)
export function skate(vel, wishX, wishZ, dt, capScale = 1, tune = null) {
  const ICE = tune ? { ...ICE_DEF, ...tune } : ICE_DEF;
  const cap = ICE.cap * capScale;
  const sp = Math.hypot(vel.x, vel.z), wl = Math.hypot(wishX, wishZ);
  if (wl < 0.05) {                                   // gliding
    if (sp > 0) { const k = Math.max(0, sp - ICE.glide * dt) / sp; vel.x *= k; vel.z *= k; }
    return;
  }
  const ux = wishX / wl, uz = wishZ / wl;
  const along = vel.x * ux + vel.z * uz;
  let lx = vel.x - ux * along, lz = vel.z - uz * along;
  let a2;
  if (along < 0) a2 = Math.min(0, along + ICE.brake * dt);                     // stopping to turn round
  else {
    const acc = ICE.startAcc + (ICE.maxAcc - ICE.startAcc) * Math.min(1, along / ICE.rampSpeed);
    a2 = along > cap ? Math.max(cap, along - ICE.brake * dt) : Math.min(cap * wl, along + acc * wl * dt);
    if (a2 < along) a2 = Math.max(a2, Math.min(along, cap));                  // never slowed just by easing off the stick
  }
  const ll = Math.hypot(lx, lz);
  if (ll > 0) { const k = Math.max(0, ll - ICE.carve * dt) / ll; lx *= k; lz *= k; }
  vel.x = ux * a2 + lx; vel.z = uz * a2 + lz;
}
