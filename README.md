# SafeTeen — demonstração com Supabase Realtime

Painel do responsável + simulador de pulseira. O botão SOS transmite alertas entre navegadores/computadores diferentes usando Supabase Realtime Broadcast. GPS, batimentos e bateria são dados demonstrativos.

## 1. Requisitos
- Node.js 18 ou superior
- Internet nos dois computadores
- Projeto Supabase ativo

## 2. Configuração local
O arquivo `.env.local` já está preenchido com a URL e a chave publicável fornecidas para o projeto SafeTeen.

No terminal, dentro desta pasta, execute:

```bash
npm install
npm run dev
```

Abra a URL que o Vite mostrar. Se alterar `.env.local`, reinicie o servidor.

## 3. Teste em dois computadores
1. Abra o painel principal no computador do responsável.
2. Aguarde o código de pareamento aparecer na área "Pareamento da pulseira".
3. Clique em "Copiar" ou anote o código.
4. No segundo computador, abra o mesmo endereço do site seguido de `/pulseira`.
5. Digite o código e clique em "Conectar pulseira".
6. Aguarde o estado conectado nos dois lados.
7. No painel do responsável, clique em "Ativar som".
8. No simulador, clique em "ACIONAR EMERGÊNCIA".
9. O painel deve receber o alerta; use "Reconhecer emergência" e "Encerrar ocorrência" para testar o retorno ao simulador.

## 4. Publicar na Vercel
1. Envie o conteúdo desta pasta para um repositório GitHub.
2. Importe o repositório na Vercel como projeto Vite.
3. Em Vercel > Settings > Environment Variables, cadastre:
   - `VITE_SUPABASE_URL` = `https://hfzrpjywcectbxzeauqk.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = sua chave `sb_publishable_...`
4. Marque Production, Preview e Development conforme necessário.
5. Salve e faça um novo Deploy.
6. Abra o domínio publicado nos dois computadores e repita o teste acima.

**Importante:** variáveis `VITE_` são incorporadas ao frontend. Use somente a chave publicável `sb_publishable_`. Nunca coloque `sb_secret_`, `service_role` ou senha do banco no frontend, no GitHub ou na Vercel como variável `VITE_`.

## 5. Como funciona
- O painel cria uma sala Realtime com o código de pareamento.
- O simulador entra na mesma sala.
- O simulador envia SOS e telemetria por Broadcast.
- O painel recebe o SOS, apresenta a ocorrência e pode enviar reconhecimento/encerramento.
- Não é necessário criar tabelas ou executar SQL para este fluxo de demonstração.

## 6. Observações
- GPS, batimentos e bateria são fictícios; não há hardware físico conectado.
- O som só pode tocar depois de uma interação do usuário, devido às regras do navegador.
- O canal é uma demonstração pública por código de sala, não um sistema de segurança pronto para produção. Para uso real, será necessário autenticação, autorização e controles adicionais de acesso.
