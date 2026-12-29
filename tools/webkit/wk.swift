// Runs the game in WebKit, the engine Safari uses, and prints the memory of its page over time.
//   swiftc -O tools/webkit/wk.swift -o /tmp/farmrun-wk && /tmp/farmrun-wk "http://localhost:5199/?auto=1&q=medium" 30 out.png
// INJECT="<js>" runs a script before the page starts. The window sits behind everything and takes no input.
import AppKit
import WebKit
// usage: wk <url> <seconds> [snapshot.png]   Loads a page in WebKit (Safari's engine) and prints the memory of its web process over time.
class H: NSObject, WKNavigationDelegate, WKScriptMessageHandler { func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) { print("page:", String("\(m.body)".prefix(1200))); fflush(stdout) }
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { print("WEB PROCESS CRASHED"); fflush(stdout); exit(2) } }
func sh(_ c: String) -> String { let p = Process(), o = Pipe(); p.launchPath = "/bin/zsh"; p.arguments = ["-c", c]; p.standardOutput = o; p.standardError = FileHandle.nullDevice; p.launch(); let d = o.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit(); return String(data: d, encoding: .utf8) ?? "" }
let a = CommandLine.arguments, app = NSApplication.shared; app.setActivationPolicy(.accessory)
let h = H(), c = WKWebViewConfiguration(); c.userContentController.add(h, name: "log"); c.preferences.setValue(false, forKey: "pageVisibilityBasedProcessSuppressionEnabled")
c.userContentController.addUserScript(WKUserScript(source: "for(const k of ['error','warn']){const o=console[k];console[k]=(...x)=>{try{webkit.messageHandlers.log.postMessage(k+': '+x.map(v=>v?.message?v.name+' '+v.message+' @ '+String(v.stack).split('\\n')[0]:String(v)).join(' '))}catch{};o.apply(console,x)}} addEventListener('error',e=>webkit.messageHandlers.log.postMessage('uncaught: '+e.message));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
if let f = ProcessInfo.processInfo.environment["INJECT"] { c.userContentController.addUserScript(WKUserScript(source: f, injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
let w = NSWindow(contentRect: NSRect(x: 0, y: 40, width: 1512, height: 860), styleMask: [.borderless], backing: .buffered, defer: false); w.level = .init(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 1); w.ignoresMouseEvents = true
let v = WKWebView(frame: w.contentLayoutRect, configuration: c); if v.responds(to: Selector(("_setWindowOcclusionDetectionEnabled:"))) { v.perform(Selector(("_setWindowOcclusionDetectionEnabled:")), with: nil) } else { print("no occlusion switch") }; v.navigationDelegate = h; w.contentView = v; w.orderBack(nil); v.load(URLRequest(url: URL(string: a[1])!))
let t0 = Date(), end = Double(a[2])!
Timer.scheduledTimer(withTimeInterval: 6, repeats: true) { t in let s = Date().timeIntervalSince(t0), pid = v.value(forKey: "_webProcessIdentifier") as! Int32
  v.evaluateJavaScript("(()=>{const g=window.__game;return g?JSON.stringify({ready:!!window.__ready,w:g.renderer?.domElement.width,h:g.renderer?.domElement.height,fr:g.time?.frame,tex:g.renderer?.info.memory.textures,geo:g.renderer?.info.memory.geometries,vis:document.visibilityState}):'no game yet'})()") { r, e in
    DispatchQueue.global().async { let f = sh("footprint \(pid) | grep -E 'Footprint|graphics|malloc|Gigacage' | sed -E 's/ +/ /g; s/.*Footprint: ([0-9]+ [MGK]B).*/TOTAL \\1/' | head -5 | cut -c1-60 | tr '\\n' '|'"); DispatchQueue.main.async { print(String(format: "%3.0f s ", s), f, r ?? e?.localizedDescription ?? ""); fflush(stdout)
      if s > end { if a.count > 3 { v.takeSnapshot(with: nil) { i, _ in if let i = i, let d = i.tiffRepresentation, let b = NSBitmapImageRep(data: d) { try? b.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[3])) }; exit(0) } } else { exit(0) } } } } } }
app.run()
