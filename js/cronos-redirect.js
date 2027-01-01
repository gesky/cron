// Endereço oficial do CronOS: https://os.cronwebstudio.com/
// Em cronwebstudio.com.br (e www), admin.html e cronos.html vão para lá,
// mantendo a query e o hash. Em os.cronwebstudio.com o painel fica neste host
// (o Worker busca o admin.html no .com.br; redirecionar de novo criaria um loop).
// localhost, 127.0.0.1 e file:// também ficam neste host, para o modo ?demo.
(function () {
  var host = location.hostname;
  var qs = location.search + location.hash;
  if (host === 'cronwebstudio.com.br' || host === 'www.cronwebstudio.com.br') {
    location.replace('https://os.cronwebstudio.com/' + qs);
    return;
  }
  if (/(^|\/)cronos\.html$/i.test(location.pathname)) {
    location.replace('admin.html' + qs);
  }
})();
