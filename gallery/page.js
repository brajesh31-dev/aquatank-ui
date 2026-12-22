// The Sound and Lights buttons on the demo pages, and what the address bar can ask for:
//   ?embed=1 hides everything but the control, ?night starts with the lights off.
{
  const F = (window.AquaTank ??= {}), q = new URLSearchParams(location.search);
  document.documentElement.classList.toggle('embed', q.get('embed') === '1');
  if (q.has('night')) F.night = 1;
  const sound = document.querySelector('[data-sound]'), lights = document.querySelector('[data-lights]');
  const heard = () => { const on = !window.AquaTank.muted; sound.setAttribute('aria-pressed', on); sound.textContent = on ? 'Sound on' : 'Sound off'; };
  if (sound) { heard(); sound.onclick = () => { window.AquaTank.muted = !window.AquaTank.muted; heard(); }; }
  const lit = () => { lights.textContent = window.AquaTank.night ? 'Lights on' : 'Lights off'; };
  if (lights) { lit(); addEventListener('aquatank-night', lit); lights.onclick = () => { window.AquaTank.night = window.AquaTank.night ? 0 : 1; }; }
}
