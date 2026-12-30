import { createApp } from "./app.js";
import { readEnvironment } from "./config/env.js";

const { PORT, HOST } = readEnvironment();
createApp((event) => console.info(JSON.stringify(event))).listen(
  PORT,
  HOST,
  () => {
    console.info("Alumnx API listening on " + HOST + ":" + PORT);
  },
);
