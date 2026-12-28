// The indicator reads the same state that assistive technology announces.
// A tab strip may scroll horizontally. Never scroll the page or modal.
export function revealChoice(button){
 const strip=button?.parentElement;
 if(!strip||strip.scrollWidth<=strip.clientWidth||!strip.clientWidth)return;
 const {left,right}=button.getBoundingClientRect(),bounds=strip.getBoundingClientRect();
 if(left<bounds.left)strip.scrollLeft+=left-bounds.left;
 else if(right>bounds.right)strip.scrollLeft+=right-bounds.right;
}
export function markChoice(button,selected){
 const pressed=String(selected);
 if(button.getAttribute('aria-pressed')===pressed)return;
 button.setAttribute('aria-pressed',pressed);
 if(selected)revealChoice(button);
}
