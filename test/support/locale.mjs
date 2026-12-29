import {language,setLocale} from '../../client/i18n.mjs';

// Capture the live binding before each test, including tests that iterate
// over multiple languages or throw midway through a translation check.
export function isolateLocale(t){
 const previous=language;
 t.after(()=>setLocale(previous));
}
