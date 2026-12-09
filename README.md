# Networked Physics

Interactive atlas of the curriculum of the Physics degrees (Bachelor and Master) of the University of Palermo: courses are linked to the
atomic concepts extracted from their published programmes (*schede di trasparenza*), and the concepts are organised in topic hierarchies.
It lets you explore the network of courses and concepts, compare courses, and look at overlaps and gaps in the programme.

![Networked Physics: the course-topic network](docs/anteprima.png)

**Open it:** `https://paganofrancesca.github.io/networked-physics/` (or locally: run `python3 -m http.server` in this folder and open http://localhost:8000/ — or just open `index.html`).

## What this repository is
A **static, read-only copy** (HTML, JavaScript and pre-computed data; no server, no database, no network requests to third parties).
It is generated from the author's working version and should not be edited by hand: changes are made in the working version and the
copy is regenerated.

## About the data
- Courses, concepts and links come from the published course sheets; concept definitions and some hierarchies were produced
  automatically (language model and embeddings) and only partly reviewed by a person. The *Hybrid* hierarchy is provisional.
  Treat the atlas as an exploration tool, not as an official description of the programmes.
- The `schede/` folder contains the course sheets (PDF) as already published by the University of Palermo; they open next to each course in the atlas.

- Generated on 2026-12-09.

## Third-party libraries (in `vendor/`)
[graphology](https://graphology.github.io/) (MIT), [Sigma.js](https://www.sigmajs.org/) (MIT), [D3](https://d3js.org/) (ISC).

## Licence
To be decided by the author (until a `LICENSE` file is added, all rights are reserved).
