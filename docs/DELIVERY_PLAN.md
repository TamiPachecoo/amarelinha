# Plano para entregas

Na venda, a opção **Entrega** registra uma entrega pendente para a compra inteira, inclusive quando há vários itens. A vendedora pode confirmar ou corrigir o endereço de entrega a partir do cadastro do cliente. O registro guarda o endereço confirmado para que uma alteração posterior no cadastro não mude uma entrega já combinada.

## Fila de entregas

A aba **Entregas** apresenta as pendências por cidade e, quando informado, por bairro. As cidades iniciais são Mateus Leme, Juatuba, Betim e Belo Horizonte. Registros sem bairro aparecem em **Bairro não informado** dentro da cidade. Cada parada mostra cliente, endereço, data da venda e observações de entrega. A cidade mostra a quantidade de paradas pendentes.

## Montar uma rota

1. Abra uma cidade e marque as paradas que sairão juntas. A seleção pode cobrir vários bairros da mesma cidade.
2. Confira os endereços e informe o total estimado em quilômetros para a rota completa. O total informado inclui o trajeto que a motorista pretende fazer. A tela mostra esse valor junto da quantidade de paradas.
3. Salve para reservar as paradas e confirme a saída quando a rota estiver pronta. A tela indica as paradas pendentes, planejadas, em rota e entregues.
4. Registre o resultado por parada. Uma entrega que precisar de nova tentativa volta para a fila sem perder o histórico da tentativa anterior.

A primeira versão usa a distância digitada pela vendedora. Duas rotas na mesma cidade podem ter quilômetros e datas diferentes. Antes da seleção, a fila mostra o número de paradas. Depois de montar a rota, a tela mostra os quilômetros estimados daquela rota.

## Custo estimado da rota

Informe a distância total em quilômetros e o preço por quilômetro (R$/km). A estimativa multiplica esses valores e apresenta o resultado em reais. Por exemplo, 25 km a R$ 2,40/km custam R$ 60,00.

## Contato do motorista e envio pelo WhatsApp

Cadastre o nome e o WhatsApp do motorista com DDD. Selecione o contato e confira a sequência das paradas antes de abrir a conversa. A mensagem numera os endereços na ordem de entrega, incluindo bairro, cidade e complemento quando disponíveis. A vendedora revisa a mensagem e confirma o envio no WhatsApp.

## Versão para teste

Marque **Entrega** ao registrar uma venda ou criar uma malinha. O endereço principal do cadastro vem selecionado quando disponível. A vendedora pode escolher outro endereço ou cadastrar um novo ali mesmo. No perfil da cliente, a seção **Endereços de entrega** guarda endereços como casa, trabalho e família, com um horário preferido por endereço. O endereço e o horário confirmados ficam registrados na venda ou na malinha.

Na página **Entregas**, selecione as entregas na ordem desejada. A mensagem do WhatsApp e a rota do Google Maps usam os endereços confirmados nessa ordem. A quilometragem é calculada pelo Google Routes a partir da retirada até a última entrega na ordem selecionada. Informe apenas o preço por km para calcular o custo. Em produção, a integração requer a variável de servidor `GOOGLE_MAPS_ROUTES_API_KEY` com acesso à Routes API. Os contatos dos motoristas ficam guardados neste navegador.

A reserva de paradas por rota, o acompanhamento dos estados de entrega e o histórico de novas tentativas continuam planejados.

## Regras para implementar

- Vincular a entrega à compra, com uma parada por endereço selecionado para aquela compra.
- Impedir que uma parada fique em duas rotas ativas. A criação da rota e a reserva das paradas acontecem juntas no banco.
- Retirar da fila as entregas ainda pendentes de vendas canceladas. Se uma rota já saiu, exigir que o operador resolva a parada antes de encerrar.
- Testar uma compra com vários itens, vários bairros da mesma cidade, entregas sem bairro e uma segunda tentativa.
