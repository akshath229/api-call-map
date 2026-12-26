<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
class BookController {
    public function buy(Request $request) {
        $v = Validator::make($request->all(), ['count' => 'required|numeric']);
        if ($v->fails()) { return Reply::json(false, ['retry_at' => 1], 'bad'); }
        return Reply::json(true, ['total' => 1, 'count' => 2]);
    }
    public function quote(Request $request) {
        $count = $request->input('count');
        return Reply::ok(['total' => $count]);
    }
    public function list() { return Reply::ok([['id' => 1]]); }
}
