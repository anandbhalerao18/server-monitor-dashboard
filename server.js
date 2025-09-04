const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const si = require("systeminformation");
const EventEmitter = require("events");

class HealthMonitor extends EventEmitter {}
const monitor = new HealthMonitor();

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

// Serve the HTML file
app.get("/", (req, res) => {
  res.sendFile(__dirname + "/public/index.html");
});

// Emit system health every 3 sec
setInterval(async () => {
  try {
    const cpu = await si.currentLoad();
    const mem = await si.mem();
    const disk = await si.fsSize();

    const stats = {
      cpu: cpu.currentLoad.toFixed(2),
      mem: ((mem.active / mem.total) * 100).toFixed(2),
      disk: disk[0] ? (disk[0].use * 100).toFixed(2) : 0
    };

    io.emit("stats", stats);

    // Get and emit system info
    const cpuInfo = await si.cpu();
    const memInfo = await si.mem();
    const diskInfo = await si.fsSize();
    
    const systemInfo = {
      cpuCores: cpuInfo.cores,
      cpuSpeed: `${cpuInfo.speed} GHz`,
      cpuProcesses: (await si.processes()).all,
      memTotal: `${(memInfo.total / 1024 / 1024 / 1024).toFixed(1)} GB`,
      memUsed: `${(memInfo.active / 1024 / 1024 / 1024).toFixed(1)} GB`,
      memFree: `${(memInfo.available / 1024 / 1024 / 1024).toFixed(1)} GB`,
      diskTotal: `${(diskInfo[0].size / 1024 / 1024 / 1024).toFixed(1)} GB`,
      diskUsed: `${(diskInfo[0].used / 1024 / 1024 / 1024).toFixed(1)} GB`,
      diskFree: `${((diskInfo[0].size - diskInfo[0].used) / 1024 / 1024 / 1024).toFixed(1)} GB`
    };
    
    io.emit("systemInfo", systemInfo);

    // Event checks
    if (stats.cpu > 70) monitor.emit("cpu:high", stats.cpu);
    if (stats.mem > 80) monitor.emit("memory:low", stats.mem);
    if (stats.disk > 85) monitor.emit("disk:full", { fs: disk[0].mount, usage: stats.disk });
  } catch (error) {
    console.error("Error fetching system info:", error);
  }
}, 3000);

// Listeners
monitor.on("cpu:high", (load) => {
  io.emit("alert", { type: "CPU", message: `High CPU Usage: ${load}%` });
});

monitor.on("memory:low", (usage) => {
  io.emit("alert", { type: "Memory", message: `High Memory Usage: ${usage}%` });
});

monitor.on("disk:full", (disk) => {
  io.emit("alert", { type: "Disk", message: `Disk ${disk.fs} almost full: ${disk.usage}%` });
});

io.on("connection", (socket) => {
  console.log("Client connected");
  
  // Send system info when requested
  socket.on("getSystemInfo", async () => {
    try {
      const cpuInfo = await si.cpu();
      const memInfo = await si.mem();
      const diskInfo = await si.fsSize();
      
      const systemInfo = {
        cpuCores: cpuInfo.cores,
        cpuSpeed: `${cpuInfo.speed} GHz`,
        cpuProcesses: (await si.processes()).all,
        memTotal: `${(memInfo.total / 1024 / 1024 / 1024).toFixed(1)} GB`,
        memUsed: `${(memInfo.active / 1024 / 1024 / 1024).toFixed(1)} GB`,
        memFree: `${(memInfo.available / 1024 / 1024 / 1024).toFixed(1)} GB`,
        diskTotal: `${(diskInfo[0].size / 1024 / 1024 / 1024).toFixed(1)} GB`,
        diskUsed: `${(diskInfo[0].used / 1024 / 1024 / 1024).toFixed(1)} GB`,
        diskFree: `${((diskInfo[0].size - diskInfo[0].used) / 1024 / 1024 / 1024).toFixed(1)} GB`
      };
      
      socket.emit("systemInfo", systemInfo);
    } catch (error) {
      console.error("Error fetching system info:", error);
    }
  });
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
