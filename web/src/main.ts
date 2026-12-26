import { runSelftest } from "./selftest";

const root = document.getElementById("root")!;

function route() {
  if (location.hash.startsWith("#/selftest")) void runSelftest(root);
  else root.innerHTML = '<h1>Float</h1><p>Work in progress. <a href="#/selftest">Open the self-test</a>.</p>';
}

window.addEventListener("hashchange", route);
route();
