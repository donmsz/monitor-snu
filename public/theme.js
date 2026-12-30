// Motyw to ustawienie urządzenia, dlatego leży poza dziennikiem. „auto” = ciemny wieczorem i w nocy albo gdy tak ma system.
window.rytmTheme = {
  get() {
    try { return localStorage.getItem('rytm-snu-motyw') || 'auto' } catch (e) { return 'auto' }
  },
  set(v) {
    try { localStorage.setItem('rytm-snu-motyw', v) } catch (e) { /* zablokowany zapis */ }
    this.apply(v)
  },
  apply(v) {
    var mode = v || this.get()
    var h = new Date().getHours()
    var dark = mode === 'dark' || (mode === 'auto' && (h >= 19 || h < 7 || matchMedia('(prefers-color-scheme: dark)').matches))
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    var meta = document.querySelector('meta[name=theme-color]')
    if (meta) meta.content = dark ? '#101116' : '#f2f4f8'
  },
}
window.rytmTheme.apply()
