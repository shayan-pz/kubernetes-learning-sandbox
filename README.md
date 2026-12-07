# Kubernetes Datadog APM and RUM Sandbox

A beginner-friendly Kubernetes sandbox that runs a small three-service application and instruments it with:

- Datadog Kubernetes infrastructure monitoring
- Datadog APM for Node.js and Python
- Distributed tracing from Node.js to Python
- Datadog Browser RUM for the frontend
- RUM-to-APM trace correlation

The project is designed for local learning and troubleshooting with **Colima**, Kubernetes, Docker-compatible image builds, Helm, and Datadog.

---

## 1. What This Project Does

The application has three components:

```text
User browser
    |
    v
Frontend (HTML + Nginx)
    |
    v
Node.js API (Express + Axios)
    |
    v
Python service (Flask)
```

When the user clicks **Call Backend**:

1. The frontend sends `GET http://localhost:3000/process`.
2. The Node.js API calls `http://python-service:5000/process` inside Kubernetes.
3. Python returns a JSON response.
4. Node.js sends the combined response back to the browser.
5. Datadog RUM records the browser view, click, and Fetch resource.
6. Datadog APM records Node.js and Python spans in one distributed trace.

Expected browser response:

```json
{
  "status": "success",
  "fromNode": "Node.js received response from Python",
  "pythonResponse": {
    "result": "Python processed your request",
    "status": "success"
  }
}
```

---

## 2. Final Working Versions

These are the versions used by the working sandbox:

| Component | Version |
|---|---:|
| Node.js base image | `node:22-alpine` |
| Node.js service version | `1.2.0` |
| `dd-trace` | `6.27.0` |
| Python base image | `python:3.11-slim` |
| Python service version | `2.1.0` |
| Flask | `3.0.0` |
| `ddtrace` | `4.17.2` |
| Frontend version | `1.2.2` |
| RUM Browser SDK | CDN v7 |

> `dd-trace` v6 requires Node.js 22 or later. Do not use `node:20-alpine` with `dd-trace` v6.

---

## 3. Architecture and Telemetry Flow

### Application flow

```text
Browser
  |
  | HTTP GET /process
  v
Node.js API
  |
  | Kubernetes Service DNS
  v
Python Service
  |
  v
JSON response
```

### APM flow

```text
Node.js dd-trace -----------\
                              \
                               > /var/run/datadog/apm.socket
                              /              |
Python ddtrace ------------/               v
                                      Datadog Trace Agent
                                              |
                                              v
                                         Datadog APM
```

### RUM flow

```text
Browser RUM SDK
      |
      | RUM events sent directly from the browser
      v
Datadog RUM intake
```

### RUM-to-APM correlation

```text
RUM button action
      |
      v
RUM Fetch resource
      |
      | trace headers injected by allowedTracingUrls
      v
Node.js APM span
      |
      v
Python APM span
```

The Cluster Agent coordinates cluster-level Kubernetes metadata. It is not the path used to forward application traces.

---

## 4. Project Structure

```text
KubernetesProject/
├── frontend/
│   ├── Dockerfile
│   ├── index.html
│   ├── rum-config.example.js
│   └── rum-config.js              # local only; ignored by Git
│
├── node-api/
│   ├── Dockerfile
│   ├── package.json
│   ├── package-lock.json
│   └── server.js
│
├── python-service/
│   ├── Dockerfile
│   ├── app.py
│   └── requirements.txt
│
├── k8s/
│   ├── frontend/
│   │   ├── deployment.yaml
│   │   └── service.yaml
│   │
│   ├── node-api/
│   │   ├── configmap.yaml
│   │   ├── deployment.yaml
│   │   └── service.yaml
│   │
│   ├── python-service/
│   │   ├── deployment.yaml
│   │   └── service.yaml
│   │
│   ├── datadog/
│   │   └── datadog-values.yaml
│   │
│   ├── jobs/                      # optional Kubernetes learning labs
│   ├── daemonset/                 # optional Kubernetes learning lab
│   └── config/                    # optional PV/PVC and Ingress labs
│
├── .gitignore
└── README.md
```

The Jobs, CronJobs, example DaemonSet, PV, PVC, and Ingress are learning exercises. They are not required for the core APM/RUM sandbox.

---

## 5. Prerequisites

Install or obtain access to:

- macOS
- Colima
- Docker CLI
- Kubernetes CLI (`kubectl`)
- Helm 3
- Git
- Node.js/npm for dependency management
- A Docker Hub account or another container registry
- A Datadog account
- A Datadog API key
- Permission to create a Datadog Browser RUM application
- A RUM application ID and RUM client token

Check the local tools:

```bash
colima version
docker --version
kubectl version --client
helm version
git --version
node --version
npm --version
```

---

## 6. Clone the Repository

```bash
git clone <GITHUB_REPOSITORY_URL>
cd KubernetesProject
```

Confirm the main folders:

```bash
ls
```

Expected:

```text
frontend
node-api
python-service
k8s
README.md
```

---

## 7. Start Colima with Kubernetes

This project uses Colima instead of Docker Desktop.

Start Colima with the Docker runtime and Kubernetes enabled:

```bash
colima start \
  --runtime docker \
  --kubernetes \
  --cpu 4 \
  --memory 8
```

If Colima is already running:

```bash
colima status
```

Select the Colima contexts:

```bash
docker context use colima
kubectl config use-context colima
```

Verify both runtimes:

```bash
docker info
kubectl get nodes
```

Expected Kubernetes node status:

```text
colima   Ready
```

---

## 8. Prepare the Node.js API

### 8.1 Install dependencies

From the project root:

```bash
cd node-api
npm install express axios cors@2.8.6 dd-trace@6.27.0
npm pkg set version="1.2.0"
npm pkg set scripts.start="node --require dd-trace/init server.js"
cd ..
```

Commit both:

```text
node-api/package.json
node-api/package-lock.json
```

### 8.2 Confirm the important package settings

```bash
npm --prefix node-api pkg get \
  version \
  scripts.start \
  dependencies.dd-trace \
  dependencies.cors
```

Expected structure:

```json
{
  "version": "1.2.0",
  "scripts.start": "node --require dd-trace/init server.js",
  "dependencies.dd-trace": "^6.27.0",
  "dependencies.cors": "^2.8.6"
}
```

The tracer is loaded before Express and Axios by using:

```text
node --require dd-trace/init server.js
```

---

## 9. Prepare the Python Service

`python-service/requirements.txt`:

```text
Flask==3.0.0
ddtrace==4.17.2
```

The Python container must start with:

```dockerfile
CMD ["ddtrace-run", "python", "app.py"]
```

This starts the Flask application through the Datadog Python tracer.

---

## 10. Create the Browser RUM Application

In Datadog:

```text
Digital Experience
→ Add an Application
→ JavaScript
```

Create an application such as:

```text
K8S Sandbox Project
```

Select the **CDN Async** setup method.

Record these values:

```text
<DATADOG_RUM_APPLICATION_ID>
<DATADOG_RUM_CLIENT_TOKEN>
<DATADOG_SITE>
<DATADOG_RUM_CDN_URL>
```

Important:

- The RUM client token is required.
- The RUM client token is not the Datadog Agent API key.
- Never put the Datadog API key in frontend JavaScript.
- Use the exact CDN URL shown by Datadog for your site.

For US1, the CDN URL normally resembles:

```text
https://www.datadoghq-browser-agent.com/us1/v7/datadog-rum.js
```

---

## 11. Create the Local RUM Configuration

Copy the safe template:

```bash
cp frontend/rum-config.example.js frontend/rum-config.js
```

Edit the local file:

```bash
nano frontend/rum-config.js
```

Replace the placeholders with the values from your Datadog RUM application.

Do not add a `remoteConfiguration` block unless remote configuration is intentionally configured in Datadog. The sandbox uses local SDK settings only.

`frontend/rum-config.js` is ignored by Git. The safe template `frontend/rum-config.example.js` is committed.

---

## 12. Configure the Datadog Agent API Key

The Datadog Agent API key is stored in a Kubernetes Secret. It is not stored in source control.

Create or update the namespace:

```bash
kubectl create namespace datadog \
  --dry-run=client \
  -o yaml | kubectl apply -f -
```

Read the key without showing it in the terminal:

```bash
read -s "DD_API_KEY?Enter the Datadog API key: "
echo
```

Create or update the Secret:

```bash
printf '%s' "$DD_API_KEY" | \
kubectl create secret generic datadog-secret \
  --namespace datadog \
  --from-file=api-key=/dev/stdin \
  --dry-run=client \
  -o yaml | kubectl apply -f -
```

Remove the variable from the shell:

```bash
unset DD_API_KEY
```

Verify only the Secret metadata:

```bash
kubectl get secret datadog-secret -n datadog
```

Expected:

```text
NAME             TYPE     DATA
datadog-secret   Opaque   1
```

---

## 13. Install the Datadog Agent with Helm

Add the official Helm repository:

```bash
helm repo add datadog https://helm.datadoghq.com
helm repo update
```

Install or update the Agent:

```bash
helm upgrade --install datadog-agent datadog/datadog \
  --namespace datadog \
  --create-namespace \
  --values k8s/datadog/datadog-values.yaml \
  --wait \
  --timeout 10m
```

Verify:

```bash
helm list -n datadog
kubectl get pods -n datadog
```

Expected components include:

```text
Datadog Node Agent       Running
Datadog Cluster Agent    Running
```

Depending on the chart version, a Datadog Operator Pod may also appear.

### 13.1 Check the APM socket

```bash
AGENT_POD=$(kubectl get pods -n datadog \
  -l app.kubernetes.io/component=agent \
  -o jsonpath='{.items[0].metadata.name}')
```

```bash
kubectl exec -n datadog "$AGENT_POD" \
  -c trace-agent -- \
  ls -l /var/run/datadog/apm.socket
```

Expected:

```text
/var/run/datadog/apm.socket
```

---

## 14. Build and Push the Images

The current manifests use the Docker Hub namespace:

```text
aliparvizi832
```

If you cannot push to that namespace, replace it in all three Deployment files with your own registry namespace.

Login:

```bash
docker login
```

### 14.1 Build Node.js

```bash
docker build --no-cache \
  -t aliparvizi832/node-api:v1.2.0 \
  ./node-api
```

Verify the runtime:

```bash
docker run --rm \
  --entrypoint node \
  aliparvizi832/node-api:v1.2.0 \
  --version
```

Expected:

```text
v22...
```

Verify the tracer:

```bash
docker run --rm \
  --entrypoint node \
  aliparvizi832/node-api:v1.2.0 \
  -p "require('dd-trace/package.json').version"
```

Expected:

```text
6.27.0
```

Push:

```bash
docker push aliparvizi832/node-api:v1.2.0
```

### 14.2 Build Python

```bash
docker build --no-cache \
  -t aliparvizi832/python-service:v2.1.0 \
  ./python-service
```

Verify `ddtrace`:

```bash
docker run --rm \
  --entrypoint python \
  aliparvizi832/python-service:v2.1.0 \
  -c "import ddtrace; print(ddtrace.__version__)"
```

Expected:

```text
4.17.2
```

Push:

```bash
docker push aliparvizi832/python-service:v2.1.0
```

### 14.3 Build the RUM-enabled frontend

The frontend image includes the local `frontend/rum-config.js` file.

```bash
docker build --no-cache \
  -t aliparvizi832/frontend:v1.2.2 \
  ./frontend
```

Push:

```bash
docker push aliparvizi832/frontend:v1.2.2
```

---

## 15. Deploy the Application

Do **not** run:

```bash
kubectl apply -R -f k8s/
```

That directory contains `k8s/datadog/datadog-values.yaml`, which is a Helm values file, not a Kubernetes manifest.

Apply only the application resources.

### 15.1 Python

```bash
kubectl apply -f k8s/python-service/service.yaml
kubectl apply -f k8s/python-service/deployment.yaml
```

### 15.2 Node.js

```bash
kubectl apply -f k8s/node-api/configmap.yaml
kubectl apply -f k8s/node-api/service.yaml
kubectl apply -f k8s/node-api/deployment.yaml
```

### 15.3 Frontend

```bash
kubectl apply -f k8s/frontend/service.yaml
kubectl apply -f k8s/frontend/deployment.yaml
```

Wait for all rollouts:

```bash
kubectl rollout status deployment/python-service-deployment
kubectl rollout status deployment/node-api
kubectl rollout status deployment/frontend
```

Check everything:

```bash
kubectl get deployments
kubectl get pods
kubectl get services
```

Expected:

```text
frontend                    1/1
node-api                    3/3
python-service-deployment   1/1
```

All application Pods should be `Running`.

---

## 16. Start the Port-Forwards

Open two terminals and keep both commands running.

### Terminal 1 — Node.js

```bash
kubectl port-forward service/node-api 3000:3000
```

### Terminal 2 — Frontend

```bash
kubectl port-forward service/frontend 8080:80
```

If a port is already in use:

```bash
lsof -nP -iTCP:3000 -sTCP:LISTEN
lsof -nP -iTCP:8080 -sTCP:LISTEN
```

Stop the stale process:

```bash
kill <PID>
```

---

## 17. Test the Backend

### Health endpoint

```bash
curl http://localhost:3000/health
```

Expected:

```json
{"status":"ok"}
```

### Full Node.js → Python flow

```bash
curl http://localhost:3000/process
```

Expected:

```json
{
  "status": "success",
  "fromNode": "Node.js received response from Python",
  "pythonResponse": {
    "result": "Python processed your request",
    "status": "success"
  }
}
```

### Browser preflight test

```bash
curl -i -X OPTIONS \
  http://localhost:3000/process \
  -H 'Origin: http://localhost:8080' \
  -H 'Access-Control-Request-Method: GET' \
  -H 'Access-Control-Request-Headers: traceparent,tracestate,baggage,x-datadog-trace-id,x-datadog-parent-id,x-datadog-origin,x-datadog-sampling-priority'
```

Expected:

```text
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: *
```

---

## 18. Test the Frontend in the Browser

Open:

```text
http://localhost:8080
```

Click **Call Backend**.

Expected: the JSON response is displayed on the page.

If the page displays `Unexpected token '<'`, confirm the running frontend contains:

```javascript
const API_URL = "http://localhost:3000/process";
```

Check inside the running Pod:

```bash
kubectl exec deployment/frontend -- \
  grep -n "API_URL" /usr/share/nginx/html/index.html
```

---

## 19. Validate APM

Generate test traffic:

```bash
for i in {1..10}; do
  curl -s http://localhost:3000/process > /dev/null
  sleep 1
done
```

In Datadog:

```text
APM
→ Trace Explorer
```

Search:

```text
service:node-api env:dev
```

Then:

```text
service:python-service env:dev
```

Open a `/process` trace.

Expected trace structure:

```text
node-api
└── Express GET /process
    └── Axios / HTTP request
        └── python-service
            └── Flask GET /process
```

Expected versions:

```text
node-api: 1.2.0
python-service: 2.1.0
```

---

## 20. Validate RUM in the Browser

Open browser Developer Tools.

### 20.1 Console checks

```javascript
window.DD_RUM
```

Expected: a Datadog RUM object.

```javascript
window.DD_RUM && window.DD_RUM.getInternalContext()
```

Expected fields include:

```text
application_id
session_id
view.id
```

### 20.2 Network checks

Refresh the page and confirm:

| Request | Expected |
|---|---:|
| `rum-config.js` | `200` |
| `datadog-rum.js` | `200` |
| Datadog browser intake request | `2xx` |
| `http://localhost:3000/process` | `200` |

Open the `/process` request and look for tracing headers such as:

```text
traceparent
tracestate
x-datadog-trace-id
x-datadog-origin
baggage
```

These headers confirm that `allowedTracingUrls` is connecting RUM to APM.

---

## 21. Validate RUM in Datadog

Open:

```text
Digital Experience
→ RUM
→ Explorer
```

Select the sandbox RUM application and use a recent time range.

Search:

```text
service:frontend env:dev
```

Expected RUM event types:

- View
- Action for the button click
- Fetch resource for `/process`
- Long task data when applicable
- APM trace connection

Open the Fetch resource for:

```text
http://localhost:3000/process
```

The related trace should show:

```text
RUM resource
  → node-api
  → python-service
```

---

## 22. Retain RUM Sessions

Some Datadog organizations use RUM retention filters. In that case, resources and APM connections may be detected while Session Explorer still shows no retained sessions.

If that happens:

```text
RUM
→ Application Management
→ K8S Sandbox Project
→ Retention Filters
```

Create an enabled filter:

| Field | Value |
|---|---|
| Name | `Retain K8S Sandbox sessions` |
| Event type | Session |
| Query | `service:frontend env:dev` |
| Retention rate | `100%` |

After saving the filter, generate a **new** browser session:

1. Open a private/incognito window.
2. Visit `http://localhost:8080`.
3. Click **Call Backend** several times.
4. Wait about 30 seconds.
5. Change tabs or close the page.

Previously discarded sessions generally do not reappear. The filter applies to newly received sessions.

Session Replay is separate from RUM session collection. If:

```javascript
sessionReplaySampleRate: 0
```

normal RUM sessions can still be collected, but Session Replay recordings will not be created.

---

## 23. Update or Rotate the Datadog API Key

If the Datadog Agent API key changes, update only the Kubernetes Secret:

```bash
read -s "DD_API_KEY?Enter the new Datadog API key: "
echo
```

```bash
printf '%s' "$DD_API_KEY" | \
kubectl create secret generic datadog-secret \
  --namespace datadog \
  --from-file=api-key=/dev/stdin \
  --dry-run=client \
  -o yaml | kubectl apply -f -
```

```bash
unset DD_API_KEY
```

Restart the Datadog workloads so they reload the Secret:

```bash
kubectl rollout restart daemonset/datadog-agent -n datadog
kubectl rollout restart deployment/datadog-agent-cluster-agent -n datadog
```

No application code or RUM configuration change is required for an Agent API key rotation.

---

## 24. Git Safety

The project must not commit:

- Datadog API keys
- `.env` files
- `frontend/rum-config.js`
- Kubernetes Secret manifests with real values
- `node_modules`

The safe RUM template is committed:

```text
frontend/rum-config.example.js
```

The real local RUM configuration is ignored:

```text
frontend/rum-config.js
```

---

## 25. Commit and Push the Project

Create a branch:

```bash
git switch -c feature/datadog-apm-rum
```

If it already exists:

```bash
git switch feature/datadog-apm-rum
```

Check ignored files:

```bash
git check-ignore -v frontend/rum-config.js
```

The safe template should not be ignored:

```bash
git check-ignore -v frontend/rum-config.example.js
```

Expected: no output.

Check that sensitive files are not tracked:

```bash
git ls-files \
  frontend/rum-config.js \
  k8s/datadog/datadog-secret.yaml
```

Expected: no output.

Stage and review:

```bash
git add .
git status
git diff --cached --stat
git diff --cached
```

Commit:

```bash
git commit -m "Add Datadog APM and RUM instrumentation"
```

Push:

```bash
git push -u origin feature/datadog-apm-rum
```

Create a pull request into `main`.

---

## 26. Verify from a Fresh Clone

This confirms that GitHub contains the instrumentation and no local-only files are required without documentation.

```bash
cd /tmp
```

```bash
git clone \
  --branch feature/datadog-apm-rum \
  <GITHUB_REPOSITORY_URL> \
  KubernetesProject-check
```

```bash
cd KubernetesProject-check
```

Confirm the important files:

```bash
ls \
  frontend/rum-config.example.js \
  k8s/datadog/datadog-values.yaml \
  node-api/package.json \
  node-api/package-lock.json \
  k8s/node-api/deployment.yaml \
  k8s/python-service/deployment.yaml
```

Confirm Node.js 22:

```bash
head -1 node-api/Dockerfile
```

Expected:

```dockerfile
FROM node:22-alpine
```

Confirm `dd-trace`:

```bash
grep -n '"dd-trace"' node-api/package.json
```

Confirm the real RUM file was not committed:

```bash
test ! -f frontend/rum-config.js && \
  echo "PASS: local RUM file was not committed"
```

---

## 27. Troubleshooting

| Problem | Likely cause | Fix |
|---|---|---|
| Docker CLI cannot connect | Colima is stopped or wrong context | Start Colima and run `docker context use colima` |
| Kubernetes API connection refused | Wrong or stopped Kubernetes context | Start Colima with `--kubernetes`; run `kubectl config use-context colima` |
| `service/node-api not found` | App not deployed in the Colima cluster | Apply Node.js Service and Deployment |
| `ErrImagePull` | Image tag does not exist in the registry | Build and push the exact tag used by the Deployment |
| Python Pod `Pending` | Deployment references a missing PVC | Remove unused PVC mount or create the PVC |
| `Unexpected token '<'` | Frontend calls `/api/process` and receives Nginx HTML | Use `http://localhost:3000/process` |
| Browser `Failed to fetch` | Node port-forward stopped or CORS preflight failed | Restart port-forward and test `OPTIONS /process` |
| `dd-trace` reports incompatible runtime | Node 20 used with `dd-trace` v6 | Use `node:22-alpine` |
| Python missing in APM | `ddtrace` absent or app not started with `ddtrace-run` | Add `ddtrace==4.17.2`, rebuild, redeploy |
| RUM SDK undefined | SDK file blocked or not loaded | Check `datadog-rum.js` in the browser Network tab |
| `No remote configuration for RUM` | Unconfigured `remoteConfiguration` block | Remove the block and use local SDK settings |
| RUM resources detected but no sessions | Sessions not retained | Create a 100% retention filter for `service:frontend env:dev` |
| Port 3000 or 8080 already in use | Old port-forward still running | Find it with `lsof` and stop the stale PID |
| `kubectl apply -R -f k8s/` fails | Helm values file is not a Kubernetes manifest | Apply application folders individually |

---

## 28. Final Validation Checklist

### Runtime

- [ ] Colima is running with Kubernetes.
- [ ] Docker context is `colima`.
- [ ] Kubernetes context is `colima`.
- [ ] Kubernetes node is `Ready`.

### Application

- [ ] Frontend Deployment is `1/1`.
- [ ] Node.js Deployment is `3/3`.
- [ ] Python Deployment is `1/1`.
- [ ] All application Pods are `Running`.
- [ ] `/health` returns `{"status":"ok"}`.
- [ ] `/process` returns the Python response.
- [ ] Browser button displays the JSON response.

### APM

- [ ] Datadog Agent Pods are running.
- [ ] APM socket exists.
- [ ] `node-api` appears in APM with `env:dev` and `version:1.2.0`.
- [ ] `python-service` appears in APM with `env:dev` and `version:2.1.0`.
- [ ] One distributed trace contains both services.

### RUM

- [ ] `window.DD_RUM` is defined.
- [ ] `getInternalContext()` returns an application ID, session ID, and view ID.
- [ ] RUM intake requests return `2xx`.
- [ ] Frontend appears as `service:frontend`, `env:dev`, `version:1.2.2`.
- [ ] View, action, and Fetch resource events are visible.
- [ ] The Fetch resource links to the backend APM trace.
- [ ] A retention filter is configured if required by the organization.

### Git

- [ ] `frontend/rum-config.js` is ignored.
- [ ] `frontend/rum-config.example.js` is committed.
- [ ] No Datadog API key is committed.
- [ ] `node_modules` is ignored.
- [ ] `package-lock.json` is committed.
- [ ] `datadog-values.yaml` is committed.
- [ ] A fresh clone contains all instrumentation instructions and safe templates.

---

# Appendix A — Application Source Files

## A.1 `node-api/server.js`

```javascript
const express = require("express");
const axios = require("axios");
const cors = require("cors");

const app = express();
const PORT = 3000;

const PYTHON_SERVICE_URL =
  process.env.PYTHON_SERVICE_URL || "http://python-service:5000";

// Open CORS is acceptable for this local learning sandbox.
app.use(cors());

app.get("/", (req, res) => {
  res.json({
    message: "Hello from Node.js API"
  });
});

app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok"
  });
});

app.get(["/process", "/api/process"], async (req, res) => {
  try {
    const response = await axios.get(
      `${PYTHON_SERVICE_URL}/process`
    );

    res.json({
      status: "success",
      fromNode: "Node.js received response from Python",
      pythonResponse: response.data
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      message: "Failed to call Python service",
      error: error.message
    });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Node.js API running on port ${PORT}`);
});
```

## A.2 `node-api/Dockerfile`

```dockerfile
FROM node:22-alpine

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY server.js .

EXPOSE 3000

CMD ["npm", "start"]
```

## A.3 `python-service/app.py`

```python
from flask import Flask, jsonify

app = Flask(__name__)


@app.route("/")
def home():
    return jsonify({"message": "Hello from Python service"})


@app.route("/process")
def process():
    return jsonify(
        {
            "status": "success",
            "result": "Python processed your request",
        }
    )


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
```

## A.4 `python-service/requirements.txt`

```text
Flask==3.0.0
ddtrace==4.17.2
```

## A.5 `python-service/Dockerfile`

```dockerfile
FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY app.py .

EXPOSE 5000

CMD ["ddtrace-run", "python", "app.py"]
```

## A.6 `frontend/index.html`

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
  />

  <title>Kubernetes Datadog Sandbox</title>

  <script src="/rum-config.js"></script>

  <style>
    body {
      font-family: Arial, sans-serif;
      padding: 40px;
      max-width: 700px;
      margin: auto;
    }

    button {
      padding: 10px 16px;
      font-size: 16px;
      cursor: pointer;
    }

    button:disabled {
      cursor: not-allowed;
      opacity: 0.6;
    }

    pre {
      background: #f4f4f4;
      padding: 16px;
      border-radius: 8px;
      overflow-x: auto;
      min-height: 60px;
      white-space: pre-wrap;
    }
  </style>
</head>

<body>
  <h1>🚀 Kubernetes Datadog Sandbox</h1>

  <p>
    This frontend calls the Node.js API, which then calls the Python service.
  </p>

  <button
    id="call-backend"
    type="button"
    onclick="callBackend()"
  >
    Call Backend
  </button>

  <h2>Response:</h2>

  <pre id="output">No response yet...</pre>

  <script>
    const API_URL = "http://localhost:3000/process";

    async function callBackend() {
      const output = document.getElementById("output");
      const button = document.getElementById("call-backend");

      output.textContent = "Loading...";
      button.disabled = true;

      try {
        const response = await fetch(API_URL);

        if (!response.ok) {
          throw new Error(
            `Backend returned HTTP ${response.status}`
          );
        }

        const contentType =
          response.headers.get("content-type") || "";

        if (!contentType.includes("application/json")) {
          const responseText = await response.text();

          throw new Error(
            "Backend returned a non-JSON response:\n\n" +
            responseText.substring(0, 200)
          );
        }

        const data = await response.json();

        output.textContent =
          JSON.stringify(data, null, 2);
      } catch (error) {
        output.textContent =
          "Error calling backend:\n\n" +
          error.message +
          "\n\nMake sure this command is running:\n" +
          "kubectl port-forward service/node-api 3000:3000";
      } finally {
        button.disabled = false;
      }
    }
  </script>
</body>
</html>
```

## A.7 `frontend/rum-config.example.js`

```javascript
(function (h, o, u, n, d) {
  h = h[d] = h[d] || {
    q: [],
    onReady: function (callback) {
      h.q.push(callback);
    }
  };

  d = o.createElement(u);
  d.async = 1;
  d.src = n;
  d.crossOrigin = "anonymous";

  n = o.getElementsByTagName(u)[0];
  n.parentNode.insertBefore(d, n);
})(
  window,
  document,
  "script",
  "<DATADOG_RUM_CDN_URL>",
  "DD_RUM"
);

window.DD_RUM.onReady(function () {
  window.DD_RUM.init({
    applicationId:
      "<DATADOG_RUM_APPLICATION_ID>",

    clientToken:
      "<DATADOG_RUM_CLIENT_TOKEN>",

    site:
      "<DATADOG_SITE>",

    service:
      "frontend",

    env:
      "dev",

    version:
      "1.2.2",

    sessionSampleRate:
      100,

    sessionReplaySampleRate:
      0,

    trackResources:
      true,

    trackUserInteractions:
      true,

    trackLongTasks:
      true,

    allowedTracingUrls: [
      "http://localhost:3000"
    ],

    traceSampleRate:
      100,

    defaultPrivacyLevel:
      "mask-user-input"
  });
});
```

## A.8 `frontend/Dockerfile`

```dockerfile
FROM nginx:alpine

COPY index.html /usr/share/nginx/html/index.html
COPY rum-config.js /usr/share/nginx/html/rum-config.js

EXPOSE 80
```

---

# Appendix B — Kubernetes Manifests

## B.1 `k8s/node-api/configmap.yaml`

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: node-config
data:
  PYTHON_SERVICE_URL: "http://python-service:5000"
```

## B.2 `k8s/node-api/service.yaml`

```yaml
apiVersion: v1
kind: Service
metadata:
  name: node-api
spec:
  type: ClusterIP
  selector:
    app: node-api
  ports:
    - protocol: TCP
      port: 3000
      targetPort: 3000
```

## B.3 `k8s/node-api/deployment.yaml`

```yaml
apiVersion: apps/v1
kind: Deployment

metadata:
  name: node-api
  labels:
    app: node-api
    tags.datadoghq.com/env: "dev"
    tags.datadoghq.com/service: "node-api"
    tags.datadoghq.com/version: "1.2.0"

spec:
  replicas: 3

  selector:
    matchLabels:
      app: node-api

  template:
    metadata:
      labels:
        app: node-api
        tags.datadoghq.com/env: "dev"
        tags.datadoghq.com/service: "node-api"
        tags.datadoghq.com/version: "1.2.0"

    spec:
      containers:
        - name: node-api
          image: aliparvizi832/node-api:v1.2.0
          imagePullPolicy: Always

          ports:
            - containerPort: 3000

          env:
            - name: PYTHON_SERVICE_URL
              valueFrom:
                configMapKeyRef:
                  name: node-config
                  key: PYTHON_SERVICE_URL

            - name: DD_TRACE_AGENT_URL
              value: "unix:///var/run/datadog/apm.socket"

            - name: DD_ENV
              valueFrom:
                fieldRef:
                  fieldPath: metadata.labels['tags.datadoghq.com/env']

            - name: DD_SERVICE
              valueFrom:
                fieldRef:
                  fieldPath: metadata.labels['tags.datadoghq.com/service']

            - name: DD_VERSION
              valueFrom:
                fieldRef:
                  fieldPath: metadata.labels['tags.datadoghq.com/version']

          volumeMounts:
            - name: datadog-apm-socket
              mountPath: /var/run/datadog

          livenessProbe:
            httpGet:
              path: /health
              port: 3000
            initialDelaySeconds: 5
            periodSeconds: 10

          readinessProbe:
            httpGet:
              path: /health
              port: 3000
            initialDelaySeconds: 5
            periodSeconds: 10

      volumes:
        - name: datadog-apm-socket
          hostPath:
            path: /var/run/datadog
            type: DirectoryOrCreate
```

## B.4 `k8s/python-service/service.yaml`

```yaml
apiVersion: v1
kind: Service
metadata:
  name: python-service
spec:
  type: ClusterIP
  selector:
    app: python-service
  ports:
    - protocol: TCP
      port: 5000
      targetPort: 5000
```

## B.5 `k8s/python-service/deployment.yaml`

```yaml
apiVersion: apps/v1
kind: Deployment

metadata:
  name: python-service-deployment
  labels:
    app: python-service
    tags.datadoghq.com/env: "dev"
    tags.datadoghq.com/service: "python-service"
    tags.datadoghq.com/version: "2.1.0"

spec:
  replicas: 1

  selector:
    matchLabels:
      app: python-service

  template:
    metadata:
      labels:
        app: python-service
        tags.datadoghq.com/env: "dev"
        tags.datadoghq.com/service: "python-service"
        tags.datadoghq.com/version: "2.1.0"

    spec:
      containers:
        - name: python-service
          image: aliparvizi832/python-service:v2.1.0
          imagePullPolicy: Always

          ports:
            - containerPort: 5000

          env:
            - name: DD_TRACE_AGENT_URL
              value: "unix:///var/run/datadog/apm.socket"

            - name: DD_ENV
              valueFrom:
                fieldRef:
                  fieldPath: metadata.labels['tags.datadoghq.com/env']

            - name: DD_SERVICE
              valueFrom:
                fieldRef:
                  fieldPath: metadata.labels['tags.datadoghq.com/service']

            - name: DD_VERSION
              valueFrom:
                fieldRef:
                  fieldPath: metadata.labels['tags.datadoghq.com/version']

          volumeMounts:
            - name: datadog-apm-socket
              mountPath: /var/run/datadog

      volumes:
        - name: datadog-apm-socket
          hostPath:
            path: /var/run/datadog
            type: DirectoryOrCreate
```

## B.6 `k8s/frontend/service.yaml`

```yaml
apiVersion: v1
kind: Service
metadata:
  name: frontend
spec:
  type: ClusterIP
  selector:
    app: frontend
  ports:
    - protocol: TCP
      port: 80
      targetPort: 80
```

## B.7 `k8s/frontend/deployment.yaml`

```yaml
apiVersion: apps/v1
kind: Deployment

metadata:
  name: frontend
  labels:
    app: frontend
    tags.datadoghq.com/env: "dev"
    tags.datadoghq.com/service: "frontend"
    tags.datadoghq.com/version: "1.2.2"

spec:
  replicas: 1

  selector:
    matchLabels:
      app: frontend

  template:
    metadata:
      labels:
        app: frontend
        tags.datadoghq.com/env: "dev"
        tags.datadoghq.com/service: "frontend"
        tags.datadoghq.com/version: "1.2.2"

    spec:
      containers:
        - name: frontend
          image: aliparvizi832/frontend:v1.2.2
          imagePullPolicy: Always

          ports:
            - containerPort: 80

          readinessProbe:
            httpGet:
              path: /
              port: 80
            initialDelaySeconds: 3
            periodSeconds: 10

          livenessProbe:
            httpGet:
              path: /
              port: 80
            initialDelaySeconds: 5
            periodSeconds: 10
```

## B.8 `k8s/datadog/datadog-values.yaml`

```yaml
datadog:
  apiKeyExistingSecret: datadog-secret

  clusterName: ali-k8s-sandbox

  site: datadoghq.com

  tags:
    - env:dev
    - project:kubernetes-sandbox

  kubelet:
    useApiServer: true

  env:
    - name: DD_HOSTNAME
      valueFrom:
        fieldRef:
          fieldPath: spec.nodeName

  apm:
    socketEnabled: true
    portEnabled: false
    socketPath: /var/run/datadog/apm.socket
    hostSocketPath: /var/run/datadog

    instrumentation:
      enabled: false

clusterAgent:
  enabled: true

  admissionController:
    enabled: false
```

---

# Appendix C — `.gitignore`

```gitignore
# Separate Helm learning project
helm/

# Datadog RUM local configuration
frontend/rum-config.js

# Secrets and environment files
.env
*.env
secrets.yaml
*-secret.yaml
k8s/datadog/.env
k8s/datadog/datadog-secret.yaml

# Node.js dependencies and logs
node_modules/
npm-debug.log*
yarn-debug.log*
yarn-error.log*

# Python temporary files and virtual environments
__pycache__/
*.py[cod]
.venv/
venv/

# Application logs
*.log

# macOS files
.DS_Store

# Generated Kubernetes and Helm output
rendered.yaml
```

---

# Official Documentation

## Colima and Kubernetes

- [Colima README](https://github.com/abiosoft/colima/blob/main/README.md)
- [Kubernetes port-forward](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_port-forward/)

## Datadog Kubernetes Agent

- [Install the Datadog Agent on Kubernetes](https://docs.datadoghq.com/containers/kubernetes/installation/?tab=helm)
- [Kubernetes monitoring overview](https://docs.datadoghq.com/containers/kubernetes/)
- [Kubernetes APM trace collection](https://docs.datadoghq.com/containers/kubernetes/apm/)
- [Datadog Helm chart values](https://github.com/DataDog/helm-charts/blob/main/charts/datadog/values.yaml)

## Datadog APM

- [Tracing Node.js applications](https://docs.datadoghq.com/tracing/trace_collection/dd_libraries/nodejs/)
- [Node.js compatibility requirements](https://docs.datadoghq.com/tracing/trace_collection/compatibility/nodejs/)
- [Tracing Python applications](https://docs.datadoghq.com/tracing/trace_collection/dd_libraries/python/)
- [Unified Service Tagging](https://docs.datadoghq.com/getting_started/tagging/unified_service_tagging/)
- [Trace Explorer](https://docs.datadoghq.com/tracing/trace_explorer/)

## Datadog RUM

- [Browser RUM setup](https://docs.datadoghq.com/real_user_monitoring/application_monitoring/browser/setup/)
- [Browser client-side setup](https://docs.datadoghq.com/real_user_monitoring/application_monitoring/browser/setup/client/)
- [Connect RUM and APM traces](https://docs.datadoghq.com/real_user_monitoring/correlate_with_other_telemetry/apm/)
- [RUM Explorer](https://docs.datadoghq.com/real_user_monitoring/explorer/)
- [RUM troubleshooting](https://docs.datadoghq.com/real_user_monitoring/application_monitoring/browser/troubleshooting/)
- [RUM retention filters](https://docs.datadoghq.com/real_user_monitoring/rum_without_limits/retention_filters/)

## GitHub

- [Pushing commits to a remote repository](https://docs.github.com/en/get-started/using-git/pushing-commits-to-a-remote-repository)
- [Adding an existing local repository to GitHub](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)
