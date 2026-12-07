/* Viste (schede) spente. Una vista spenta non ha il pulsante in alto e non si apre, ma il suo codice e i suoi dati restano:
   per riaccenderla basta toglierla da questo elenco (la copia pubblica va poi rigenerata con tools/build_public.py).
   Nomi: overlap, hierarchy (Semantic Hierarchy), similarity, communities (Community Explorer), flow, compare.
   Spente il 7 dicembre 2026: hierarchy e communities (si decidera' piu' avanti se riaccenderle).
   Le prove possono imporre un altro elenco definendo window.ATLAS_VIEWS_OFF = [] prima di caricare la pagina. */
window.ATLAS_VIEWS_OFF = window.ATLAS_VIEWS_OFF || ['hierarchy', 'communities'];
