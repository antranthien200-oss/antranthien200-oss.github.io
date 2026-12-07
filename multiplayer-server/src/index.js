import { defineServer, defineRoom, matchMaker } from "colyseus";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { CityRoom } from "./rooms/CityRoom.js";

const port = Number(process.env.PORT || 2567);
const eventLoopDelay = monitorEventLoopDelay({ resolution: 20 });
eventLoopDelay.enable();
matchMaker.controller.exposedMethods = ["join", "reconnect"];

const server = defineServer({
  rooms: { city: defineRoom(CityRoom) },
  express: (app) => {
    app.get("/", (_req, res) => res.status(200).send("Balls Shenanigan multiplayer server"));
    app.get("/status", (_req, res) => {
      res.set("Access-Control-Allow-Origin", "*");
      res.set("Cache-Control", "no-store, no-cache, must-revalidate");
      const players = Math.max(0, Number(matchMaker.stats.local.ccu) || 0);
      res.status(200).json({ ok: true, players, capacity: 16 });
    });
    app.get("/health", (_req, res) => {
      const metrics=CityRoom.performanceMetrics;
      res.status(200).json({
        ok: true,
        room: "city",
        maxPlayers: 16,
        tickHz: 20,
        statePatchHz: 20,
        projectileSnapshotHz: 20,
        serverLoad: {
          tickMsAverage: Number(metrics.tickMsAverage.toFixed(2)),
          tickMsMax: Number(metrics.tickMsMax.toFixed(2)),
          tickOverruns: metrics.tickOverruns,
          tickSamples: metrics.tickSamples,
          tickErrors: metrics.tickErrors,
          consecutiveTickErrors: metrics.consecutiveTickErrors,
          lastTickErrorAt: metrics.lastTickErrorAt,
          lastTickError: metrics.lastTickError,
          eventLoopLagP95Ms: Number((eventLoopDelay.percentile(95)/1e6).toFixed(2)),
          eventLoopLagMaxMs: Number((eventLoopDelay.max/1e6).toFixed(2))
        },
        buildCommit: process.env.RENDER_GIT_COMMIT || "local"
      });
    });
  }
});

await server.listen(port);
await matchMaker.createRoom("city", {});
console.log("[balls-shenanigan] single city server listening on port", port);
