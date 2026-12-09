"""Reproducible unsigned iOS PoC artifacts. No signing service or credentials.

Native action keys checked against the official Cherri action definitions.
Signing/import/device behavior must still be verified on iPhone/macOS.
"""
from pathlib import Path
import plistlib
import uuid

OUT = Path(__file__).resolve().parents[1] / 'shortcuts' / 'travel-quick-log'
OUT.mkdir(parents=True, exist_ok=True)

def token(output):
    return {'Value': {'OutputUUID': output, 'Type': 'ActionOutput', 'OutputName': 'Result'}, 'WFSerializationType': 'WFTextTokenAttachment'}

def text(parts):
    value, spans = '', {}
    for part in parts:
        if isinstance(part, dict):
            spans['{%d, 1}' % len(value)] = part['Value']; value += '\ufffc'
        else:
            value += part
    return {'Value': {'string': value, 'attachmentsByRange': spans}, 'WFSerializationType': 'WFTextTokenString'}

def action(actions, name, **params):
    output = str(uuid.uuid4()).upper()
    actions.append({'WFWorkflowActionIdentifier': 'is.workflow.actions.' + name, 'WFWorkflowActionParameters': {**params, 'UUID': output}})
    return token(output)

def workflow(name, actions, share=False):
    data = {'WFWorkflowName': name, 'WFWorkflowActions': actions, 'WFWorkflowClientVersion': '3036.0.4.2', 'WFWorkflowMinimumClientVersion': 900,
            'WFWorkflowTypes': ['ActionExtension'] if share else [], 'WFWorkflowInputContentItemClasses': ['WFImageContentItem', 'WFGenericFileContentItem', 'WFStringContentItem'],
            'WFWorkflowIcon': {'WFWorkflowIconStartColor': 4282601983, 'WFWorkflowIconGlyphNumber': 59827}, 'WFWorkflowImportQuestions': []}
    path = OUT / (name + '_unsigned.shortcut')
    path.write_bytes(plistlib.dumps(data, fmt=plistlib.FMT_XML, sort_keys=False))

actions = []
action(actions, 'comment', WFCommentActionText='LOCAL-ONLY POC. Saves a JSON file before any network request. Select On My iPhone. No device token or live URL is bundled. UUID-shaped random ID is a dedup key, not an authentication secret.')
types = action(actions, 'list', WFItems=['arrival', 'departure', 'meal_start', 'meal_end', 'shopping', 'memo'])
kind = action(actions, 'choosefromlist', WFInput=types, WFChooseFromListActionPrompt='기록 유형 선택 · 시각은 선택 직후 저장', WFChooseFromListActionSelectMultiple=False)
now = action(actions, 'date', WFDateActionMode='Current Date')
stamp = action(actions, 'format.date', WFDate=now, WFDateFormatStyle='Custom', WFTimeFormatStyle='None', WFDateFormat="yyyy-MM-dd'T'HH:mm:ss.SSSXXX")
day = action(actions, 'format.date', WFDate=now, WFDateFormatStyle='Custom', WFTimeFormatStyle='None', WFDateFormat='yyyy-MM-dd')
pieces = [action(actions, 'number.random', WFRandomNumberMinimum=lo, WFRandomNumberMaximum=hi) for lo, hi in [(10000000, 99999999), (1000, 9999), (100, 999), (100, 999), (100000, 999999), (100000, 999999)]]
capture_id = action(actions, 'gettext', WFTextActionText=text([pieces[0], '-', pieces[1], '-4', pieces[2], '-8', pieces[3], '-', pieces[4], pieces[5]]))
payload = action(actions, 'gettext', WFTextActionText=text(['{"captureId":"', capture_id, '","tripId":null,"source":"ios_shortcut","type":"', kind,
    '","capturedAtUtc":"', stamp, '","occurredAtUtc":"', stamp, '","localDate":"', day,
    '","timeZone":null,"offsetMinutes":null,"timePrecision":"exact","timeEvidence":"device_capture","place":null,"rawText":"","transcript":null,"attachmentIds":[],"mealSessionId":null,"visitSessionId":null}']))
named = action(actions, 'setitemname', WFInput=payload, WFName=text(['travel-', capture_id, '.json']), WFDontIncludeFileExtension=False)
action(actions, 'documentpicker.save', WFInput=named, WFAskWhereToSave=True, WFSaveFileOverwrite=False)
action(actions, 'alert', WFAlertActionTitle='파일 저장 단계 완료', WFAlertActionMessage='선택한 나의 iPhone 경로에 JSON이 있는지 확인하세요. 취소·저장 실패 시 기록 완료로 간주하지 마세요. 웹앱에서 가져오거나 재전송 단축어로 같은 파일을 전송합니다. 식사 세션 연결·공유 이미지 자동 업로드는 이 PoC의 미검증 범위입니다.', WFAlertActionCancelButtonShown=False)
workflow('여행 빠른 기록 PoC', actions)

actions = []
action(actions, 'comment', WFCommentActionText='POC RETRY. Does not generate a new ID or delete the source file. Configure ONLY an approved isolated Preview URL after approval. Token is requested at runtime, never bundled. Native HTTP failures may stop this shortcut; the original file stays on device.')
file = action(actions, 'file.select', SelectMultiple=False)
dictionary = action(actions, 'detect.dictionary', WFInput=file)
capture_id = action(actions, 'getvalueforkey', WFInput=dictionary, WFDictionaryKey='captureId', WFGetDictionaryValueType='Value')
device_token = action(actions, 'ask', WFAskActionPrompt='이 기기의 수집 전용 토큰을 입력하세요. 채팅이나 공유 파일에 저장하지 마세요.', WFInputType='Text', WFAllowsMultilineText=False)
headers = {'Value': {'WFDictionaryFieldValueItems': []}, 'WFSerializationType': 'WFDictionaryFieldValue'}
for key, value in [('Authorization', text(['Bearer ', device_token])), ('Idempotency-Key', capture_id), ('Content-Type', 'application/json')]:
    headers['Value']['WFDictionaryFieldValueItems'].append({'WFItemType': 0, 'WFKey': text([key]), 'WFValue': text([value]) if not isinstance(value, dict) else value})
response = action(actions, 'downloadurl', WFURL='https://APPROVED-PREVIEW-REQUIRED.invalid/api/travel-log/captures', WFHTTPMethod='POST', WFHTTPBodyType='File', WFRequestVariable=file, WFHTTPHeaders=headers)
action(actions, 'showresult', Text=response)
action(actions, 'alert', WFAlertActionMessage='서버 응답의 captureId와 transportState=server_saved를 확인하세요. Notion 반영 완료가 아닙니다. 오류나 응답 유실 시 원본 파일을 유지하고 동일 파일로 다시 실행하세요.', WFAlertActionCancelButtonShown=False)
workflow('여행 기록 다시 보내기 PoC', actions)

actions = []
action(actions, 'comment', WFCommentActionText='SHARE-SHEET LOCAL SAVE POC. Preserves original selected files only. No OCR, EXIF, grouping, upload or transaction merge. Keep originals until web import is verified.')
shared = {'Value': {'Type': 'ExtensionInput'}, 'WFSerializationType': 'WFTextTokenAttachment'}
action(actions, 'documentpicker.save', WFInput=shared, WFAskWhereToSave=True, WFSaveFileOverwrite=False)
action(actions, 'alert', WFAlertActionMessage='선택한 기기 폴더에서 공유 원본을 확인하세요. 이 PoC는 이미지와 메타데이터의 서버 연결을 자동 완료하지 않습니다. 웹앱의 사진/영수증 기록에서 원본을 선택해 주세요.', WFAlertActionCancelButtonShown=False)
workflow('여행 기록 원본 보관 PoC', actions, share=True)
print('Built 3 unsigned, credential-free shortcut PoCs. iPhone validation required.')
