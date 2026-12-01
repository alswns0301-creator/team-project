import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Vehicle } from "../../../packages/contracts";
import { money } from "./api";
import { Button, Notice, useApp } from "./components";
export function GeoMap({
  vehicles,
  onBounds,
}: {
  vehicles: Vehicle[];
  onBounds: (bounds: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    layer = useRef<L.LayerGroup | null>(null),
    callbacks = useRef({ onBounds });
  const { go } = useApp();
  const [error, setError] = useState("");
  callbacks.current = { onBounds };
  useEffect(() => {
    const instance = L.map(container.current!).setView([37.484, 126.929], 13);
    map.current = instance;
    layer.current = L.layerGroup().addTo(instance);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    })
      .on("tileerror", () =>
        setError(
          "지도 타일을 불러오지 못했습니다. 아래 차량 목록은 계속 이용할 수 있어요.",
        ),
      )
      .addTo(instance);
    let popupPanning = false;
    instance.on("autopanstart", () => { popupPanning = true; });
    const update = () => {
      if (popupPanning) {
        popupPanning = false;
        return;
      }
      const b = instance.getBounds();
      callbacks.current.onBounds(
        [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(","),
      );
    };
    instance.on("moveend", update);
    update();
    return () => {
      instance.remove();
      map.current = null;
      layer.current = null;
    };
  }, []);
  useEffect(() => {
    const instance = map.current;
    const markers = layer.current;
    if (!instance || !markers) return;
    const redraw = () => {
      markers.clearLayers();
      const groups: { point: L.Point; vehicles: Vehicle[] }[] = [];
      for (const vehicle of vehicles) {
        const point = instance.project([vehicle.latitude, vehicle.longitude]);
        const group = groups.find(
          (item) => Math.abs(item.point.x - point.x) < 92 &&
            Math.abs(item.point.y - point.y) < 44,
        );
        if (group) group.vehicles.push(vehicle);
        else groups.push({ point, vehicles: [vehicle] });
      }
      for (const group of groups) {
        const [first] = group.vehicles;
        const single = group.vehicles.length === 1;
        const label = single ? money(first.dailyPrice) : `차량 ${group.vehicles.length}대`;
        const marker = L.marker([first.latitude, first.longitude], {
          title: single ? `${first.name}, 하루 ${label}` : `${label} 보기`,
          icon: L.divIcon({
            className: "price-marker",
            html: `<span>${label}</span>`,
            iconSize: [88, 32],
            iconAnchor: [44, 36],
          }),
        }).addTo(markers);
        if (single) {
          marker.on("click", () => go(12, { vehicle: first.id }));
        } else {
          const list = document.createElement("div");
          list.className = "map-vehicle-list";
          for (const vehicle of group.vehicles) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = `${vehicle.name}, 하루 ${money(vehicle.dailyPrice)}`;
            button.addEventListener("click", () => go(12, { vehicle: vehicle.id }));
            list.append(button);
          }
          marker.bindPopup(list, {
            maxWidth: 224,
            maxHeight: 184,
            autoPanPaddingTopLeft: L.point(52, 12),
            autoPanPaddingBottomRight: L.point(12, 12),
          });
        }
      }
    };
    redraw();
    instance.on("zoomend", redraw);
    return () => { instance.off("zoomend", redraw); };
  }, [vehicles]);
  return (
    <>
      <div className="geo-map" ref={container} aria-label="주변 차량 지도" />
      <Button
        secondary
        onClick={() =>
          navigator.geolocation?.getCurrentPosition(
            (p) =>
              map.current?.setView([p.coords.latitude, p.coords.longitude], 14),
            () => setError("현재 위치 권한을 확인해 주세요."),
            { timeout: 15000 },
          )
        }
      >
        현재 위치에서 찾기
      </Button>
      {error && <Notice>{error}</Notice>}
      <Button
        secondary
        onClick={() => {
          if (map.current) map.current.setZoom(17);
        }}
      >
        건물·상호명 자세히 보기
      </Button>
      <p className="muted">
        지도 이동·확대 후 이 지역에서 다시 검색합니다. 마커는 대략적인
        위치입니다.
      </p>
    </>
  );
}
