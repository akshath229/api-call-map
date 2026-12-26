class Config { static const String host = 'https://api.example.test'; static const String base = '$host/api/v1/'; }
class Paths { static const String buy = 'books/buy'; static const String quote = 'books/quote'; }
class ServerAnswer {
  dynamic _all = {};
  ServerAnswer(final String text) { _all = jsonDecode(text); }
  bool get isSuccess => _all['status'] == 'success';
  dynamic get _data => _all['payload'];
  Map<String, dynamic>? get dataMap => isSuccess ? _data : null;
  String get errorMsg => _all['problem'] ?? '';
}
class ServerApi {
  Future<ServerAnswer> send({final String? other, required final String path, final Map<String, String>? parameters}) async {
    final Uri uri = Uri.parse((other ?? Config.base) + path);
    final Map<String, String> post = parameters ?? {};
    post['session_key'] = 'x';
    final res = await httpClient.post(uri, body: post);
    return ServerAnswer(res.body);
  }
  Future upload({required final String path, Map<String, String>? parameters, Function(ServerAnswer a)? onSuccess}) async {
    final Uri uri = Uri.parse(Config.base + path);
    final request = httpClient.MultipartRequest('POST', uri);
    final response = await request.send();
    await response.stream.bytesToString().then((text) async {
      final a = ServerAnswer(text);
      if (onSuccess != null) onSuccess(a);
    });
  }
}
class BookController {
  Future<num> buy() async {
    final r = await ServerApi().send(path: Paths.buy, parameters: {'pages': '1'});
    return r.dataMap?['price'];
  }
  void quote() {
    ServerApi().upload(path: Paths.quote, parameters: {'count': '1'}, onSuccess: (a) { print(a.dataMap?['cost']); });
  }
}
class Home { static Widget upload(BuildContext c) => Home(); }
class Main { static ServerApi? _api; static ServerApi get api => _api ??= ServerApi(); }
class PassOn {
  void load({Function(ServerAnswer a)? onSuccess}) { Main.api.upload(path: Paths.quote, parameters: {'count': '1'}, onSuccess: onSuccess); }
  void screen() { PassOn().load(onSuccess: (a) { final d = a.dataMap; print(d?['page_total']); }); }
  Future<String?> _post(String path, Map<String, String> parameters) async { final r = await Main.api.send(path: path, parameters: parameters); return r.errorMsg; }
  Future<String?> sellNow() => _post(Paths.buy, {'counts': '1'});
}
