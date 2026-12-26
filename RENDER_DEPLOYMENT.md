# Deploy BridgeCall to Render

This package is configured for a Node.js web service. Render supplies the public HTTPS URL and supports inbound WebSocket connections.

## 1. Prepare the code repository

1. Download and extract `bridgecall-render-deployment.zip`.
2. Create a GitHub account and a new repository, or use an existing GitHub account/repository.
3. Upload the extracted project files to that repository. Do not upload `node_modules`, `.cache`, or other generated dependency directories.

You will need a GitHub account to give Render access to the code. Do not share your password or API keys in this chat.

## 2. Create the Render web service

1. Create a Render account at https://render.com and sign in.
2. In the Render dashboard, choose **New > Web Service**.
3. Connect GitHub and select the repository you created.
4. Use these settings:

| Setting | Value |
| --- | --- |
| Runtime | Node |
| Branch | `main` (or the branch you used) |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |
| Instance plan | Choose an always-on plan if available. The Free plan can sleep and restart, which can interrupt calls. |

Do not hardcode a port. The server already binds to `0.0.0.0` and uses Render's `PORT` environment variable when it is present.

5. Click **Deploy Web Service**.

## 3. Open the website

When deployment finishes, Render assigns a URL like:

```text
https://your-service-name.onrender.com
```

Open that URL in your browser. Test `/api/health` as well; it should return a JSON response containing `"ok":true`.

To test a call, open the site in two separate browser profiles or devices, create a room in one, and open the generated invite link in the other.

## Important limitations

- This is the current prototype deployment, not a hardened production release.
- Rooms are stored in memory and disappear when the service restarts.
- The current WebRTC configuration uses public STUN servers. Reliable calls across different networks may require a TURN server.
- Translation and neural voice providers are public/best-effort services and can have quotas or availability limits.
- The app does not currently provide production authentication or a hardened private-room authorization system.
- Render plan pricing, bandwidth, and always-on requirements are separate from the app and may incur operating costs.

Render documentation: https://render.com/docs/web-services and https://render.com/docs/websocket
