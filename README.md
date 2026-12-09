# Networked Physics

Interactive atlas of the curriculum of the Physics degrees (Bachelor and Master) of the University of Palermo: courses are linked to the
atomic concepts extracted from their published programmes (*schede di trasparenza*), and the concepts are organised in topic hierarchies.
It lets you explore the network of courses and concepts, compare courses, and look at overlaps and gaps in the programme.

![Networked Physics: the course-topic network](docs/anteprima.png)

**Open it:** `https://<utente>.github.io/<repository>/` (or locally: run `python3 -m http.server` in this folder and open http://localhost:8000/ — or just open `index.html`).

## About the data
- Courses, concepts and links come from the published course sheets; concept definitions and some hierarchies were produced
  automatically (language model and embeddings) and only partly reviewed by a person. The *Hybrid* hierarchy combines embeddings with language-model judgements and reviews, and is not validated unit by unit by a person.
  Treat the atlas as an exploration tool, not as an official description of the programmes.
- The `schede/` folder contains the course sheets (PDF) as already published by the University of Palermo; they open next to each course in the atlas.
- Generated on 2026-12-09.

## Third-party libraries (in `vendor/`)
[graphology](https://graphology.github.io/) (MIT), [Sigma.js](https://www.sigmajs.org/) (MIT), [D3](https://d3js.org/) (ISC).
