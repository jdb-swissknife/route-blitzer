import maplibregl from "maplibre-gl";
import type { FieldPin } from "./field-pins";
const COLORS: Record<string, string> = {
  callback_due: "#f59e0b",
  callback: "#f59e0b",
  booked: "#10b981",
  book: "#10b981",
  retry_not_home: "#94a3b8",
  not_home: "#94a3b8",
  not_interested: "#ef4444",
};
export function renderFieldPins(
  map: maplibregl.Map,
  pins: FieldPin[],
  toggle: (pin: FieldPin) => void,
  action: (pin: FieldPin, intent: "primary" | "secondary" | "cleanup") => void,
  busy: boolean,
) {
  return pins.map((pin) => {
    const el = document.createElement("div");
    el.dataset.fieldPropertyKey = pin.key;
    el.dataset.pinKind = pin.kind;
    el.dataset.pinLatitude = String(pin.lat);
    el.dataset.pinLongitude = String(pin.lng);
    if (pin.kind === "provisional" || pin.kind === "address") el.dataset.provisionalPin = "true";
    if (pin.kind === "address") el.dataset.addressProvisionalPin = "true";
    if (pin.active) el.dataset.activeDoor = "true";
    if (pin.homeId) el.dataset.homeId = String(pin.homeId);
    // MapLibre projects this outer element from the map origin. Relative
    // positioning puts markers in document flow and shifts each later pin by
    // another 44px. Absolute positioning also anchors the address flag inside
    // this fixed-size hit target without moving the geographic dot.
    el.style.cssText = `width:44px;height:44px;position:absolute;z-index:${pin.flagOpen ? 20 : 1};`;
    for (const event of [
      "pointerdown",
      "pointerup",
      "touchstart",
      "touchend",
      "dblclick",
    ])
      el.addEventListener(event, (e) => e.stopPropagation());
    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText =
      "width:44px;height:44px;padding:10px;background:transparent;border:0;cursor:pointer;";
    button.setAttribute("aria-label", `Pin at ${pin.address}`);
    button.setAttribute("aria-expanded", String(!!pin.flagOpen));
    const dot = document.createElement("span");
    dot.style.cssText = `display:block;width:24px;height:24px;position:relative;border-radius:50%;border:3px solid white;background:${COLORS[pin.status] ?? "#64748b"};box-shadow:0 2px 6px #0005;`;
    if (pin.active) {
      const ring = document.createElement("span");
      ring.className = "field-presence-pulse";
      ring.setAttribute("aria-hidden", "true");
      dot.appendChild(ring);
    }
    button.appendChild(dot);
    el.appendChild(button);
    button.onclick = (e) => {
      e.stopPropagation();
      toggle(pin);
    };
    if (pin.flagOpen) {
      const flag = document.createElement("div");
      flag.dataset.fieldAddressFlag = "true";
      flag.style.cssText =
        "position:absolute;bottom:43px;left:50%;transform:translateX(-50%);width:max-content;max-width:min(280px,78vw);background:white;color:#1e293b;padding:8px 10px;border-radius:8px;box-shadow:0 2px 8px #0005;font:600 12px sans-serif;";
      flag.onclick = (e) => e.stopPropagation();
      const address = document.createElement("div");
      address.textContent = pin.address;
      flag.appendChild(address);
      const state = document.createElement("small");
      state.style.cssText = "display:block;margin:4px 0;font-weight:400;";
      state.textContent =
        pin.kind === "address" ? "Address match only · Roof not confirmed · Visit not saved" :
        pin.kind === "saved" || pin.kind === "home"
          ? `${pin.status === "retry_not_home" ? "Not Home" : pin.status === "not_interested" ? "Not Interested" : pin.status === "callback_due" ? "Callback" : pin.status === "booked" ? "Booked" : pin.status} saved${pin.active ? " · At door" : ""}`
          : pin.active
            ? `At door${pin.repName ? " · " + pin.repName : ""}`
            : "Visit not saved";
      flag.appendChild(state);
      const addButton = (
        label: string,
        intent: "primary" | "secondary" | "cleanup",
      ) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.disabled = busy;
        b.style.cssText =
          "display:block;min-height:44px;width:100%;background:white;border:0;border-top:1px solid #e2e8f0;text-align:left;color:#334155;cursor:pointer;";
        b.onclick = (e) => {
          e.stopPropagation();
          action(pin, intent);
        };
        flag.appendChild(b);
      };
      if (pin.action) addButton(pin.action, "primary");
      if (pin.secondary) addButton(pin.secondary, "secondary");
      if (pin.cleanup) addButton(pin.kind === "address" ? "Clear address pin" : "Wrong home / clear selection", "cleanup");
      el.appendChild(flag);
    }
    return new maplibregl.Marker({
      element: el,
      anchor: "center",
      offset: [0, 0],
      subpixelPositioning: true,
    })
      .setLngLat([pin.lng, pin.lat])
      .addTo(map);
  });
}
