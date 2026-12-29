# boardlier - backend

- Antes de qualquer task, leia `ARCHITECTURE.md` e `docs/contract/project-contract.yaml`.
- Os padrões valem mesmo quando a task não os menciona. Se conflitarem com o pedido, pergunte ao usuário.
- Task que muda entidade, regra, endpoint ou evento de socket em relação ao contrato: pare e peça a atualização dele. Aprovada a nova versão, rode o modo Sincronizar do agent `ddd-backend-architect` antes da task.
- Estado de partida só sai do servidor por `viewFor`. Nenhum outro código o envia nem o registra em log.
- O servidor tem várias instâncias. Nada privado passa pelo Redis, e envio só acontece em `afterCommit`.
- Cite o ID da regra (`BR-001`) no nome do teste que a cobre.
- Termine com `npm run lint`, `npm run build`, `npm test` e `npm run test:e2e` passando.
