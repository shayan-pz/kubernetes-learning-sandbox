# Kubernetes Datadog APM and RUM Sandbox

A beginner-friendly Kubernetes sandbox that runs a small three-service application and instruments it with:

- Datadog Kubernetes infrastructure monitoring
- Datadog APM for Node.js and Python
- Distributed tracing from Node.js to Python
- Datadog Browser RUM for the frontend
- RUM-to-APM trace correlation

The project is designed for local learning and troubleshooting with **Colima**, Kubernetes, Helm, and Datadog.

> **Important final fixes**
>
> 1. The Python Deployment must use `aliparvizi832/python-service:v2.1.0`. The older `v2` image does not contain `ddtrace`.
> 2. Every tester creates their own local `frontend/rum-config.js`.
> 3. Kubernetes stores that file in a `rum-config` ConfigMap and mounts it over `/usr/share/nginx/html/rum-config.js`.
> 4. This prevents RUM data from being sent to the sandbox owner's Datadog RUM application.

---

## 1. What This Project Does

The application contains three components:

```text
User browser
    |
    v
Frontend (HTML + Nginx + Datadog Browser RUM)
    |
    | GET http://localhost:3000/process
    v
Node.js API (Express + Axios + dd-trace)
    |
    | GET http://python-service:5000/process
    v
Python service (Flask + ddtrace)
    |
    v
JSON response returned to the browser
```

When the user clicks **Call Backend**:

1. The frontend sends a request to the Node.js API.
2. Node.js calls the Python Service through Kubernetes DNS.
3. Python returns a JSON response.
4. Node.js sends the combined response to the browser.
5. Browser RUM records the view, button action, and Fetch resource.
6. APM records the Node.js and Python spans in one distributed trace.

Expected response:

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

| Component | Final value |
|---|---|
| Runtime | Colima with Docker runtime and Kubernetes |
| Node.js base image | `node:22-alpine` |
| Node.js image | `aliparvizi832/node-api:v1.2.0` |
| Node.js service version | `1.2.0` |
| `dd-trace` | `6.27.0` |
| Python base image | `python:3.11-slim` |
| Python image | `aliparvizi832/python-service:v2.1.0` |
| Python service version | `2.1.0` |
| Flask | `3.0.0` |
| `ddtrace` | `4.17.2` |
| Frontend image | `aliparvizi832/frontend:v1.2.2` |
| Frontend version | `1.2.2` |
| Browser RUM SDK | CDN Async, v7 |

> `dd-trace` v6 requires Node.js 22 or later. Do not use `node:20-alpine` with `dd-trace` v6.

---

## 3. Telemetry Flow

### APM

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

### RUM

```text
Browser RUM SDK
      |
      | browser telemetry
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
      | trace headers from allowedTracingUrls
      v
Node.js APM span
      |
      v
Python APM span
```

The Datadog Cluster Agent coordinates cluster-level Kubernetes metadata. It is not the normal path used to forward application traces.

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
│   ├── node-api/
│   │   ├── configmap.yaml
│   │   ├── deployment.yaml
│   │   └── service.yaml
│   ├── python-service/
│   │   ├── deployment.yaml
│   │   └── service.yaml
│   └── datadog/
│       └── datadog-values.yaml
│
├── .gitignore
└── README.md
```

The repository also contains optional Kubernetes learning exercises such as Jobs, CronJobs, an example DaemonSet, PV/PVC, and Ingress. They are not required for the core APM/RUM sandbox.

---

## 5. Prerequisites

Install or obtain access to:

- macOS
- Colima
- Docker CLI
- `kubectl`
- Helm 3
- Git
- A Datadog organization
- A Datadog API key
- Permission to create a Browser RUM application
- A RUM application ID and client token

Check the tools:

```bash
colima version
docker --version
kubectl version --client
helm version
git --version
```

---

## 6. Clone the Repository

```bash
git clone https://github.com/shayan-pz/kubernetes-learning-sandbox.git
cd kubernetes-learning-sandbox
```

---

## 7. Start Colima

Start Colima with the Docker runtime and Kubernetes:

```bash
colima start \
  --runtime docker \
  --kubernetes \
  --cpu 4 \
  --memory 8
```

Select the Colima contexts:

```bash
docker context use colima
kubectl config use-context colima
```

Verify:

```bash
colima status
docker info
kubectl get nodes
```

Expected:

```text
colima   Ready
```

---

## 8. Create a Browser RUM Application

In Datadog:

```text
Digital Experience
→ Add an Application
→ JavaScript
```

1. Name the application, for example `K8S Sandbox Project`.
2. Select **CDN Async**.
3. Record:
   - Application ID
   - Client token
   - Datadog site
   - CDN URL

The RUM client token is not the Datadog Agent API key.

Never put the Agent API key in browser JavaScript.

---

## 9. Create Your Local RUM Configuration

Copy the safe template:

```bash
cp frontend/rum-config.example.js frontend/rum-config.js
```

Edit it:

```bash
nano frontend/rum-config.js
```

Use this configuration and replace the placeholders:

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
    applicationId: "<DATADOG_RUM_APPLICATION_ID>",
    clientToken: "<DATADOG_RUM_CLIENT_TOKEN>",
    site: "<DATADOG_SITE>",

    service: "frontend",
    env: "dev",
    version: "1.2.2",

    sessionSampleRate: 100,
    sessionReplaySampleRate: 0,

    trackResources: true,
    trackUserInteractions: true,
    trackLongTasks: true,

    allowedTracingUrls: [
      "http://localhost:3000"
    ],

    traceSampleRate: 100,
    defaultPrivacyLevel: "mask-user-input"
  });
});
```

Do not add `remoteConfiguration` unless you intentionally configure that feature in Datadog.

`frontend/rum-config.js` is local and ignored by Git.

---

## 10. Create the Per-User RUM ConfigMap

Create or update a Kubernetes ConfigMap from your local RUM file:

```bash
kubectl create configmap rum-config \
  --from-file=rum-config.js=frontend/rum-config.js \
  --dry-run=client \
  -o yaml | kubectl apply -f -
```

Expected:

```text
configmap/rum-config created
```

or:

```text
configmap/rum-config configured
```

Confirm the key exists:

```bash
kubectl get configmap rum-config \
  -o jsonpath='{range $key,$value := .data}{$key}{"\n"}{end}'
```

Expected:

```text
rum-config.js
```

### Why this is required

The shared frontend image may contain a RUM file from the image build. The ConfigMap mount overrides that file at runtime.

```text
Your local rum-config.js
        |
        v
Kubernetes ConfigMap: rum-config
        |
        v
/usr/share/nginx/html/rum-config.js
        |
        v
Your own Datadog RUM application
```

---

## 11. Configure the Datadog Agent API Key

Create the namespace:

```bash
kubectl create namespace datadog \
  --dry-run=client \
  -o yaml | kubectl apply -f -
```

Read the API key securely:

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

Remove it from the shell:

```bash
unset DD_API_KEY
```

Verify only the Secret metadata:

```bash
kubectl get secret datadog-secret -n datadog
```

---

## 12. Configure the Datadog Helm Values

Open:

```bash
nano k8s/datadog/datadog-values.yaml
```

Confirm:

```yaml
datadog:
  apiKeyExistingSecret: datadog-secret

  clusterName: <UNIQUE_CLUSTER_NAME>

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

Use a unique cluster name for each teammate.

Use the correct Datadog site for your organization.

---

## 13. Install the Datadog Agent with Helm

```bash
helm repo add datadog https://helm.datadoghq.com
helm repo update
```

Install or update:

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
kubectl get daemonsets,deployments,pods -n datadog
```

Check the APM socket:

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

## 14. Confirm the Final Kubernetes Images

The manifests must use:

```text
Frontend: aliparvizi832/frontend:v1.2.2
Node.js:  aliparvizi832/node-api:v1.2.0
Python:   aliparvizi832/python-service:v2.1.0
```

The Python Deployment must not use:

```text
aliparvizi832/python-service:v2
```

That older image does not contain `ddtrace`.

---

## 15. Final Python Deployment

`k8s/python-service/deployment.yaml`:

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

The Python service is stateless. It does not require the old `demo-pvc` mount.

---

## 16. Final Frontend Deployment

`k8s/frontend/deployment.yaml`:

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

          volumeMounts:
            - name: rum-config
              mountPath: /usr/share/nginx/html/rum-config.js
              subPath: rum-config.js
              readOnly: true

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

      volumes:
        - name: rum-config
          configMap:
            name: rum-config
            items:
              - key: rum-config.js
                path: rum-config.js
```

The ConfigMap must exist before the frontend Pod starts.

---

## 17. Deploy the Application

Do not run:

```bash
kubectl apply -R -f k8s/
```

The directory contains `datadog-values.yaml`, which is a Helm values file rather than a Kubernetes manifest.

Apply resources explicitly and in this order:

### Python

```bash
kubectl apply -f k8s/python-service/service.yaml
kubectl apply -f k8s/python-service/deployment.yaml
```

### Node.js

```bash
kubectl apply -f k8s/node-api/configmap.yaml
kubectl apply -f k8s/node-api/service.yaml
kubectl apply -f k8s/node-api/deployment.yaml
```

### Per-user RUM ConfigMap

```bash
kubectl create configmap rum-config \
  --from-file=rum-config.js=frontend/rum-config.js \
  --dry-run=client \
  -o yaml | kubectl apply -f -
```

### Frontend

```bash
kubectl apply -f k8s/frontend/service.yaml
kubectl apply -f k8s/frontend/deployment.yaml
```

Wait for the rollouts:

```bash
kubectl rollout status deployment/python-service-deployment
kubectl rollout status deployment/node-api
kubectl rollout status deployment/frontend
```

Verify:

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

---

## 18. Verify the Images and Instrumentation

Check images:

```bash
kubectl get deployments \
  -o custom-columns='DEPLOYMENT:.metadata.name,IMAGE:.spec.template.spec.containers[*].image'
```

Expected:

```text
frontend                    aliparvizi832/frontend:v1.2.2
node-api                    aliparvizi832/node-api:v1.2.0
python-service-deployment   aliparvizi832/python-service:v2.1.0
```

Confirm Python contains `ddtrace`:

```bash
kubectl exec deployment/python-service-deployment -- \
  python -c "import ddtrace; print(ddtrace.__version__)"
```

Expected:

```text
4.17.2
```

Check Python APM environment variables:

```bash
kubectl exec deployment/python-service-deployment -- \
  env | grep -E '^DD_(ENV|SERVICE|VERSION|TRACE_AGENT_URL)='
```

Expected:

```text
DD_ENV=dev
DD_SERVICE=python-service
DD_VERSION=2.1.0
DD_TRACE_AGENT_URL=unix:///var/run/datadog/apm.socket
```

---

## 19. Verify the Per-User RUM File

Confirm the ConfigMap:

```bash
kubectl get configmap rum-config
```

Confirm the mounted file:

```bash
kubectl exec deployment/frontend -- \
  ls -l /usr/share/nginx/html/rum-config.js
```

Compare the local and mounted checksums without displaying the token:

```bash
LOCAL_RUM_SHA=$(shasum -a 256 frontend/rum-config.js | awk '{print $1}')

POD_RUM_SHA=$(kubectl exec deployment/frontend -- \
  sha256sum /usr/share/nginx/html/rum-config.js | awk '{print $1}')
```

```bash
if [ "$LOCAL_RUM_SHA" = "$POD_RUM_SHA" ]; then
  echo "PASS: the frontend is serving the local RUM configuration"
else
  echo "FAIL: the mounted RUM configuration does not match"
fi
```

Expected:

```text
PASS: the frontend is serving the local RUM configuration
```

---

## 20. Start the Port-Forwards

Terminal 1:

```bash
kubectl port-forward service/node-api 3000:3000
```

Terminal 2:

```bash
kubectl port-forward service/frontend 8080:80
```

Keep both terminals open.

If a port is already in use:

```bash
lsof -nP -iTCP:3000 -sTCP:LISTEN
lsof -nP -iTCP:8080 -sTCP:LISTEN
```

---

## 21. Test the Application

Health check:

```bash
curl http://localhost:3000/health
```

Expected:

```json
{"status":"ok"}
```

Full Node.js → Python flow:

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

Open:

```text
http://localhost:8080
```

Click **Call Backend**.

The same JSON should appear in the browser.

---

## 22. Validate APM

Generate traffic:

```bash
for i in {1..10}; do
  curl -s http://localhost:3000/process > /dev/null
  sleep 1
done
```

In Datadog:

```text
APM → Trace Explorer
```

Search:

```text
service:node-api env:dev
```

and:

```text
service:python-service env:dev
```

Open a `/process` trace.

Expected:

```text
node-api
└── Express GET /process
    └── outbound HTTP / Axios span
        └── python-service
            └── Flask GET /process
```

Confirm:

```text
node-api version: 1.2.0
python-service version: 2.1.0
```

---

## 23. Validate RUM

In the browser Console:

```javascript
window.DD_RUM
```

Expected: a Datadog RUM object.

Then:

```javascript
window.DD_RUM && window.DD_RUM.getInternalContext()
```

Expected fields:

```text
application_id
session_id
view.id
```

In the browser Network panel, confirm:

| Request | Expected |
|---|---|
| `rum-config.js` | `200` |
| `datadog-rum.js` | `200` |
| `/process` | `200` |
| Datadog browser intake | `2xx` |

Open `/process` and confirm tracing headers such as:

```text
traceparent
tracestate
x-datadog-trace-id
x-datadog-origin
baggage
```

In Datadog:

```text
Digital Experience → RUM → Explorer
```

Search:

```text
service:frontend env:dev
```

Expected:

- View
- Call Backend action
- Fetch resource for `/process`
- Deployment version `1.2.2`
- Related backend APM trace

---

## 24. Retain RUM Sessions

Some organizations require a RUM retention filter before sessions appear in Session Explorer.

Create an enabled filter:

| Field | Value |
|---|---|
| Name | `Retain K8S Sandbox sessions` |
| Event type | Session |
| Query | `service:frontend env:dev` |
| Retention rate | `100%` |

Generate a new session after saving the filter:

1. Open a private browser window.
2. Visit `http://localhost:8080`.
3. Click **Call Backend** several times.
4. Wait about 30 seconds.
5. Close or background the tab.

Previously discarded sessions are not restored.

---

## 25. Update the RUM Configuration Later

Because the ConfigMap file is mounted with `subPath`, a running Pod does not automatically receive later ConfigMap changes.

After editing `frontend/rum-config.js`, run:

```bash
kubectl create configmap rum-config \
  --from-file=rum-config.js=frontend/rum-config.js \
  --dry-run=client \
  -o yaml | kubectl apply -f -
```

Restart the frontend:

```bash
kubectl rollout restart deployment/frontend
kubectl rollout status deployment/frontend
```

Repeat the checksum validation.

---

## 26. Optional: Build a Clean Frontend Image

The ConfigMap mount already overrides the file in the existing shared image, so rebuilding is not required for the working sandbox.

For future shared images, use a Dockerfile that does not copy organization-specific RUM configuration:

```dockerfile
FROM nginx:alpine

COPY index.html /usr/share/nginx/html/index.html

EXPOSE 80
```

The RUM file will still be mounted at runtime from the ConfigMap.

---

## 27. Git Safety

Do not commit:

- Datadog API keys
- `.env` files
- `frontend/rum-config.js`
- Kubernetes Secret files containing real values
- `node_modules`

Commit:

- `frontend/rum-config.example.js`
- `k8s/datadog/datadog-values.yaml`
- Kubernetes Deployments and Services
- `README.md`

Confirm the real RUM file is ignored:

```bash
git check-ignore -v frontend/rum-config.js
```

---

## 28. Troubleshooting

| Problem | Likely cause | Fix |
|---|---|---|
| Docker CLI cannot connect | Colima is stopped or wrong context | Start Colima and run `docker context use colima` |
| Kubernetes API connection refused | Wrong Kubernetes context | Run `kubectl config use-context colima` |
| `ErrImagePull` | Image tag does not exist | Push the exact tag used by the Deployment |
| Python works but does not appear in APM | Deployment uses `python-service:v2` | Use `python-service:v2.1.0` and version `2.1.0` |
| Frontend Pod cannot start | `rum-config` ConfigMap is missing | Create the ConfigMap before applying the frontend Deployment |
| RUM data goes to the owner's application | Shared image's embedded RUM file is served | Mount the per-user `rum-config` ConfigMap |
| ConfigMap changed but browser gets old values | `subPath` mount does not update existing Pod | Update the ConfigMap and restart the frontend |
| `Unexpected token '<'` | Frontend calls `/api/process` and receives Nginx HTML | Use `http://localhost:3000/process` |
| Browser shows `Failed to fetch` | Node port-forward stopped or CORS failed | Restart the port-forward and test the preflight request |
| Node.js APM missing | Node 20 used with `dd-trace` v6 | Use Node 22 and load `dd-trace/init` first |
| RUM resources exist but no sessions | Sessions are not retained | Create the 100% retention filter |
| Recursive `kubectl apply` fails | It tries to apply the Helm values file | Apply the app manifests explicitly |

---

## 29. Final Checklist

### Runtime

- [ ] Colima is running with Kubernetes.
- [ ] Docker context is `colima`.
- [ ] Kubernetes context is `colima`.
- [ ] Kubernetes node is `Ready`.

### Application

- [ ] Frontend is `1/1`.
- [ ] Node.js is `3/3`.
- [ ] Python is `1/1`.
- [ ] Browser button returns the Python response.

### APM

- [ ] Datadog Agent and Cluster Agent Pods are running.
- [ ] Node.js uses version `1.2.0`.
- [ ] Python Deployment uses `python-service:v2.1.0`.
- [ ] Python uses `DD_VERSION=2.1.0`.
- [ ] Python contains `ddtrace`.
- [ ] One trace connects Node.js and Python.

### RUM

- [ ] Local `frontend/rum-config.js` uses the tester's RUM application.
- [ ] `rum-config` ConfigMap exists.
- [ ] Frontend mounts the ConfigMap over `/usr/share/nginx/html/rum-config.js`.
- [ ] Local and in-Pod RUM checksums match.
- [ ] RUM view, action, and resource events appear.
- [ ] RUM resource links to the APM trace.
- [ ] A retention filter retains sessions when required.

### Security

- [ ] No Datadog API key is committed.
- [ ] `frontend/rum-config.js` is ignored.
- [ ] Only `rum-config.example.js` is committed.

---

## Official Documentation

### Datadog Kubernetes and APM

- https://docs.datadoghq.com/containers/kubernetes/installation/
- https://docs.datadoghq.com/containers/kubernetes/apm/
- https://docs.datadoghq.com/containers/cluster_agent/
- https://docs.datadoghq.com/tracing/trace_collection/dd_libraries/nodejs/
- https://docs.datadoghq.com/tracing/trace_collection/compatibility/nodejs/
- https://docs.datadoghq.com/tracing/trace_collection/dd_libraries/python/
- https://docs.datadoghq.com/getting_started/tagging/unified_service_tagging/
- https://docs.datadoghq.com/tracing/trace_explorer/

### Datadog RUM

- https://docs.datadoghq.com/real_user_monitoring/application_monitoring/browser/setup/
- https://docs.datadoghq.com/real_user_monitoring/correlate_with_other_telemetry/apm/
- https://docs.datadoghq.com/real_user_monitoring/explorer/
- https://docs.datadoghq.com/real_user_monitoring/application_monitoring/browser/troubleshooting/
- https://docs.datadoghq.com/real_user_monitoring/rum_without_limits/retention_filters/

### Kubernetes and Colima

- https://github.com/abiosoft/colima
- https://kubernetes.io/docs/concepts/configuration/configmap/
- https://kubernetes.io/docs/reference/kubectl/generated/kubectl_port-forward/
