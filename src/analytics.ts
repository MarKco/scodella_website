// Contatore di visite GoatCounter (anonimo, senza cookie: vedi `#/privacy`). Lo script c'è solo nella build (vite.config.ts).
import { LANGS } from './i18n';

interface GoatCounter {
  count(data: { path: string; title: string }): void;
  get_data(vars?: object): Record<string, unknown>;
}
const goatcounter = (): GoatCounter | undefined => (window as unknown as { goatcounter?: GoatCounter }).goatcounter;

/** Come l'app Android: una nuova visita al ritorno in primo piano solo se l'ultima è di almeno 12 ore fa. */
export const RESUME_GAP_MS = 12 * 60 * 60 * 1000;
/** Istante dell'ultima visita contata, solo in memoria: non si salva nulla nel browser (vedi `#/privacy`). */
let lastCountedAt = 0;
/** `get_data` si sostituisce una volta sola per copia dello script, anche se si conta più volte. */
const patched = new WeakSet<object>();

/**
 * Una visita, come pagina «/<lingua>» (es. «/hi»): è l'unico dato oltre a quelli tecnici del browser, e permette di sapere in che lingua
 * si usa il sito; mai il giorno, il menu né i nomi dei bambini. Lo script aggiunge da solo la parte `?…` dell'indirizzo (`q`), che
 * contiene menu e lingua (e, all'avvio dall'icona Home, i nomi): qui la si svuota prima di inviare. Con il segnale «Do Not Track»
 * non invia nulla. La lingua è quella con cui si apre il sito: un cambio fatto dopo non conta una seconda visita.
 * Va chiamata all'apertura; per chi riprende la pagina rimasta in memoria (icona Home di Android) vedi `countOnResume`.
 */
export function countVisit(lang: string): void {
  if (navigator.doNotTrack === '1' || !LANGS.some((l) => l.code === lang)) return;
  const script = document.querySelector<HTMLScriptElement>('script[data-goatcounter]');
  if (!script) return;
  lastCountedAt = Date.now();
  const send = () => {
    const gc = goatcounter();
    if (!gc?.count) return;
    if (!patched.has(gc)) {
      patched.add(gc);
      const original = gc.get_data.bind(gc);
      gc.get_data = (vars) => ({ ...original(vars), q: '' });
    }
    gc.count({ path: `/${lang}`, title: 'Scodella' });
  };
  if (goatcounter()?.count) send();
  else script.addEventListener('load', send, { once: true });
}

/**
 * Chi apre il sito dall'icona Home di Android spesso riprende la pagina rimasta in memoria, senza ricaricarla: `countVisit` non scatterebbe
 * mai. Al ritorno in primo piano, se l'ultima visita contata è di almeno 12 ore fa, se ne conta una nuova (con la lingua di quel momento).
 * Restituisce la funzione che toglie l'ascolto.
 */
export function countOnResume(currentLang: () => string): () => void {
  const onChange = () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCountedAt >= RESUME_GAP_MS) countVisit(currentLang());
  };
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}
