// Talks to the Studio over postMessage (see @semipress/extension-api PanelRequest/PanelReply).
let nextId = 0;
const pending = new Map();

function call(op, args) {
  const id = String(++nextId);
  parent.postMessage({ id, op, args }, "*");
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

window.addEventListener("message", (event) => {
  if (event.source !== parent) return;
  const reply = event.data;
  const waiting = pending.get(reply && reply.id);
  if (!waiting) return;
  pending.delete(reply.id);
  if (reply.ok) waiting.resolve(reply.result);
  else waiting.reject(new Error(reply.error));
});

const $ = (id) => document.getElementById(id);

async function refresh() {
  const { entries } = await call("list", {});
  const list = $("files");
  list.innerHTML = "";
  for (const entry of entries.filter((e) => e.type === "file")) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = "#";
    link.textContent = entry.path;
    link.onclick = async (event) => {
      event.preventDefault();
      const { content } = await call("read", { path: entry.path });
      $("name").value = entry.path;
      $("body").value = content;
    };
    item.append(link);
    list.append(item);
  }
}

$("save").onclick = async () => {
  try {
    await call("write", { path: $("name").value, content: $("body").value });
    $("status").textContent = "Saved.";
    await refresh();
  } catch (err) {
    $("status").textContent = err.message;
  }
};

refresh().catch((err) => {
  $("status").textContent = err.message;
});
