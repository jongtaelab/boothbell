/**
 * 문자 개인정보 수집 게이트.
 * 발신 계정만 넣었다고 켜지지 않는다. 실제 발송 작업과 사전승인을 마친 뒤
 * 운영자가 명시적으로 SMS_DELIVERY_ENABLED=true 를 설정해야 한다.
 */
export function smsDeliveryConfigured(): boolean {
  return process.env.SMS_DELIVERY_ENABLED === "true"
    && Boolean(process.env.ALIGO_API_KEY && process.env.ALIGO_USER_ID && process.env.ALIGO_SENDER);
}
