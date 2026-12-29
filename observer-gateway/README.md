# Observer Gateway prototype

Run from PowerShell:

```powershell
$env:OBSERVER_GATEWAY_TOKEN = 'replace-with-a-long-secret'
node .\server.js
```

Open `http://127.0.0.1:8787`. This prototype implements two remote observer slots, a single control lease, automatic lease expiry, and host priority. It currently records commands only. The next adapter will translate accepted commands into CS2 console input and connect the preview stream.

Do not bind this to `0.0.0.0` or forward port 8787 until it is behind Tailscale or another private VPN.
