<?php
namespace App\Http\Controllers;
class Reply {
    public static function ok($resultData) { return self::json(true, $resultData); }
    public static function json(bool $ok, $resultData, string $err = '') {
        $out = ['status' => $ok ? 'success' : 'failed', 'payload' => $resultData, 'problem' => $err];
        return response()->json($out, 200);
    }
}
