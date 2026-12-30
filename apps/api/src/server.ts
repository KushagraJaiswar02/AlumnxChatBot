import { createApp } from "./app.js";
import { readEnvironment } from "./config/env.js";

const environment = readEnvironment();
const { PORT, HOST } = environment;
createApp((event) => console.info(JSON.stringify(event)), environment).listen(
  PORT,
  HOST,
  () => {
    console.info("Alumnx API listening on " + HOST + ":" + PORT);
  },
);
