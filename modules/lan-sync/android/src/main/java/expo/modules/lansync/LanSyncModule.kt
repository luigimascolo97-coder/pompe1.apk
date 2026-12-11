package expo.modules.lansync

import android.content.Context
import android.net.wifi.WifiManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.ServerSocket
import java.net.Socket

// Scambio dati sulla stessa rete locale (Wi-Fi o hotspot), senza server esterni né Bluetooth:
// chi invia annuncia il pacchetto via UDP broadcast e lo serve via TCP; chi riceve ascolta gli annunci e scarica.
// Indipendente dall'audio: non tocca la lettura ad alta voce di Diesel AI.
class LanSyncModule : Module() {
  companion object {
    const val TCP_PORT = 47820
    const val UDP_PORT = 47821
  }

  @Volatile private var hosting = false
  @Volatile private var payload: ByteArray = ByteArray(0)
  @Volatile private var announce: String = ""
  private var server: ServerSocket? = null

  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw IllegalStateException("App non pronta")

  override fun definition() = ModuleDefinition {
    Name("LanSync")

    AsyncFunction("startHost") { data: String, info: String ->
      stopHosting()
      payload = data.toByteArray(Charsets.UTF_8)
      announce = info
      val ss = ServerSocket()
      ss.reuseAddress = true
      ss.bind(InetSocketAddress(TCP_PORT))
      server = ss
      hosting = true
      Thread { acceptLoop(ss) }.apply { isDaemon = true; start() }
      Thread { beaconLoop() }.apply { isDaemon = true; start() }
      localIps()
    }

    AsyncFunction("stopHost") {
      stopHosting()
    }

    AsyncFunction("discover") { timeoutMs: Int ->
      discover(timeoutMs)
    }

    AsyncFunction("download") { host: String ->
      download(host)
    }

    AsyncFunction("localIps") {
      localIps()
    }

    OnDestroy {
      stopHosting()
    }
  }

  private fun stopHosting() {
    hosting = false
    try { server?.close() } catch (_: Exception) {}
    server = null
  }

  private fun acceptLoop(ss: ServerSocket) {
    while (hosting) {
      val client: Socket = try { ss.accept() } catch (_: Exception) { break }
      Thread {
        try {
          client.soTimeout = 15000
          val line = BufferedReader(InputStreamReader(client.getInputStream())).readLine() ?: ""
          val out = client.getOutputStream()
          out.write(if (line.trim() == "INFO") announce.toByteArray(Charsets.UTF_8) else payload)
          out.flush()
        } catch (_: Exception) {
        } finally {
          try { client.close() } catch (_: Exception) {}
        }
      }.apply { isDaemon = true; start() }
    }
  }

  private fun broadcastTargets(): List<InetAddress> {
    val out = mutableListOf<InetAddress>()
    try {
      for (ni in NetworkInterface.getNetworkInterfaces()) {
        if (!ni.isUp || ni.isLoopback) continue
        for (ia in ni.interfaceAddresses) ia.broadcast?.let { out.add(it) }
      }
    } catch (_: Exception) {}
    try { out.add(InetAddress.getByName("255.255.255.255")) } catch (_: Exception) {}
    return out.distinct()
  }

  private fun beaconLoop() {
    try {
      DatagramSocket().use { s ->
        s.broadcast = true
        while (hosting) {
          val bytes = announce.toByteArray(Charsets.UTF_8)
          for (addr in broadcastTargets()) {
            try { s.send(DatagramPacket(bytes, bytes.size, addr, UDP_PORT)) } catch (_: Exception) {}
          }
          Thread.sleep(1000)
        }
      }
    } catch (_: Exception) {}
  }

  private fun discover(timeoutMs: Int): List<Map<String, String>> {
    val found = LinkedHashMap<String, Map<String, String>>()
    val mine = localIps().toSet()
    var lock: WifiManager.MulticastLock? = null
    var socket: DatagramSocket? = null
    try {
      val wifi = context.getSystemService(Context.WIFI_SERVICE) as? WifiManager
      lock = wifi?.createMulticastLock("lansync")?.apply { setReferenceCounted(false); acquire() }
      val s = DatagramSocket(null).apply {
        reuseAddress = true
        broadcast = true
        soTimeout = 400
        bind(InetSocketAddress(UDP_PORT))
      }
      socket = s
      val deadline = System.currentTimeMillis() + timeoutMs.coerceIn(500, 15000)
      val buf = ByteArray(16384)
      while (System.currentTimeMillis() < deadline) {
        val packet = DatagramPacket(buf, buf.size)
        try { s.receive(packet) } catch (_: Exception) { continue }
        val host = packet.address?.hostAddress ?: continue
        if (host in mine) continue
        found[host] = mapOf("host" to host, "info" to String(packet.data, 0, packet.length, Charsets.UTF_8))
      }
    } finally {
      try { socket?.close() } catch (_: Exception) {}
      try { lock?.release() } catch (_: Exception) {}
    }
    return found.values.toList()
  }

  private fun download(host: String): String {
    Socket().use { s ->
      s.connect(InetSocketAddress(host, TCP_PORT), 5000)
      s.soTimeout = 60000
      val out = s.getOutputStream()
      out.write("DATA\n".toByteArray(Charsets.UTF_8))
      out.flush()
      return s.getInputStream().readBytes().toString(Charsets.UTF_8)
    }
  }

  private fun localIps(): List<String> {
    val out = mutableListOf<String>()
    try {
      for (ni in NetworkInterface.getNetworkInterfaces()) {
        if (!ni.isUp || ni.isLoopback) continue
        for (a in ni.inetAddresses) if (a is Inet4Address && !a.isLoopbackAddress) a.hostAddress?.let { out.add(it) }
      }
    } catch (_: Exception) {}
    return out
  }
}
